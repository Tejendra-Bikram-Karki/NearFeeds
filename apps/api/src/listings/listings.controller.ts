import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ERROR_CODES,
  ORGANIZATION_PERMISSIONS as O,
  PLATFORM_PERMISSIONS as P,
} from '@nearfeeds/constants';
import {
  adminListingQuerySchema,
  businessListingSchema,
  exploreQuerySchema,
  jobActionSchema,
  jobDecisionSchema,
  listingListQuerySchema,
  placeImportSchema,
  placeRowsImportSchema,
} from '@nearfeeds/validation';
import type { Response } from 'express';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { ProblemException } from '../common/problem-details';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { type OrgRequest, RequireOrgPermissions } from '../organizations/org-permissions.guard';
import { ListingsService } from './listings.service';
import { PlaceImportService } from './place-import.service';

const uuid = new ParseUUIDPipe();

function viewerId(req: AuthedRequest): string | null {
  const auth = req.auth;
  if (!auth || (auth.mfaEnabled && !auth.mfaVerified)) return null;
  return auth.user.id;
}

/**
 * Business listings (places, offers, tours). Organizations post them with the
 * same roles that post jobs: jobs.read, jobs.write and jobs.publish.
 */
@ApiTags('Listings')
@Controller()
export class ListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly importer: PlaceImportService,
  ) {}

  // --- Organization ----------------------------------------------------------

  @Get('orgs/:orgId/listings')
  @RequireOrgPermissions(O.JOBS_READ)
  async list(
    @Param('orgId') orgId: string,
    @Query(new ZodPipe(listingListQuerySchema)) query: z.output<typeof listingListQuerySchema>,
  ) {
    return { data: await this.listings.list(orgId, query.status) };
  }

  @Post('orgs/:orgId/listings')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgPermissions(O.JOBS_WRITE)
  async create(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(businessListingSchema)) body: z.output<typeof businessListingSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.listings.create(orgId, auth.user.id, body, requestMeta(req)) };
  }

  @Get('orgs/:orgId/listings/:listingId')
  @RequireOrgPermissions(O.JOBS_READ)
  async get(@Param('orgId') orgId: string, @Param('listingId', uuid) listingId: string) {
    return { data: await this.listings.get(orgId, listingId) };
  }

  @Put('orgs/:orgId/listings/:listingId')
  @RequireOrgPermissions(O.JOBS_WRITE)
  async update(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('listingId', uuid) listingId: string,
    @Body(new ZodPipe(businessListingSchema)) body: z.output<typeof businessListingSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.listings.update(orgId, listingId, auth.user.id, body, requestMeta(req)),
    };
  }

  @Post('orgs/:orgId/listings/:listingId/actions')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.JOBS_WRITE)
  async act(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('listingId', uuid) listingId: string,
    @Body(new ZodPipe(jobActionSchema)) body: z.output<typeof jobActionSchema>,
    @Req() req: OrgRequest,
  ) {
    if (body.action === 'publish' && !req.orgAccess!.permissions.has(O.JOBS_PUBLISH)) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.TENANT_FORBIDDEN,
        'Your role cannot publish listings.',
      );
    }
    return {
      data: await this.listings.act(orgId, listingId, auth.user.id, body.action, requestMeta(req)),
    };
  }

  // --- Public ----------------------------------------------------------------

  @Public()
  @Get('explore/:sector/listings')
  async explore(
    @Param('sector') sector: string,
    @Query(new ZodPipe(exploreQuerySchema)) query: z.output<typeof exploreQuerySchema>,
  ) {
    return this.listings.explore(sector.toLowerCase(), query);
  }

  @Public()
  @Get('organizations/:slug/listings')
  async organizationListings(@Param('slug') slug: string) {
    return { data: await this.listings.forOrganization(slug.toLowerCase()) };
  }

  @Public()
  @Get('listings/sitemap')
  async sitemap() {
    return { data: await this.listings.sitemapEntries() };
  }

  @Public()
  @Get('listings/media/:documentId')
  @Header('cache-control', 'private, max-age=300')
  async media(
    @Param('documentId', uuid) documentId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    res.redirect(302, await this.listings.imageUrl(documentId, viewerId(req)));
  }

  @Public()
  @Get('listings/:listingId')
  async publicListing(@Param('listingId', uuid) listingId: string) {
    return { data: await this.listings.getPublic(listingId) };
  }

  // --- Platform moderation ---------------------------------------------------

  @Get('admin/listings')
  @RequirePermissions(P.LISTINGS_READ)
  async queue(
    @Query(new ZodPipe(adminListingQuerySchema)) query: z.output<typeof adminListingQuerySchema>,
  ) {
    return { data: await this.listings.moderationQueue(query) };
  }

  @Post('admin/listings/:listingId/decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(P.LISTINGS_MODERATE)
  async decide(
    @Auth() auth: AuthContext,
    @Param('listingId', uuid) listingId: string,
    @Body(new ZodPipe(jobDecisionSchema)) body: z.output<typeof jobDecisionSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.listings.decide(listingId, auth.user.id, body, requestMeta(req));
  }

  /** Imports named places around a point from OpenStreetMap (Shops, Restaurants, Stays). */
  @Post('admin/sectors/:slug/import')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.SETTINGS_MANAGE)
  async importPlaces(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Body(new ZodPipe(placeImportSchema)) body: z.output<typeof placeImportSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.importer.import(slug.toLowerCase(), auth.user.id, body, requestMeta(req)),
    };
  }
  /** Imports places from a spreadsheet into any sector that lists places. */
  @Post('admin/sectors/:slug/import-rows')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.SETTINGS_MANAGE)
  async importRows(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Body(new ZodPipe(placeRowsImportSchema)) body: z.output<typeof placeRowsImportSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.importer.importRows(
        slug.toLowerCase(),
        auth.user.id,
        body.rows,
        requestMeta(req),
      ),
    };
  }
}
