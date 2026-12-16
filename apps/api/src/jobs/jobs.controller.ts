import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ERROR_CODES,
  ORGANIZATION_PERMISSIONS as O,
  PLATFORM_PERMISSIONS as P,
} from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import {
  browsePageSchema,
  candidateDiscoverySchema,
  jobActionSchema,
  adminJobListQuerySchema,
  jobDecisionSchema,
  jobDiscoverySchema,
  jobListQuerySchema,
  jobSchema,
  localitySearchSchema,
  reverseGeocodeSchema,
  mapBoundsSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { ProblemException } from '../common/problem-details';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { PRISMA } from '../infrastructure/database.module';
import { type OrgRequest, RequireOrgPermissions } from '../organizations/org-permissions.guard';
import { GeocoderService } from '../geo/geocoder.service';
import { BrowseService } from './browse.service';
import { DiscoveryService } from './discovery.service';
import { HomeStatsService } from './home-stats.service';
import { sectorFields } from '../sectors/sectors.service';
import { JobsService } from './jobs.service';

const uuid = new ParseUUIDPipe();

/** A fully signed-in user on a public route, or null (anonymous or second factor pending). */
function viewerId(req: AuthedRequest): string | null {
  const auth = req.auth;
  if (!auth || (auth.mfaEnabled && !auth.mfaVerified)) return null;
  return auth.user.id;
}

@ApiTags('Jobs')
@Controller()
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly discovery: DiscoveryService,
    private readonly homeStats: HomeStatsService,
    private readonly browse: BrowseService,
    private readonly geocoder: GeocoderService,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
  ) {}

  // --- Employer ---------------------------------------------------------------

  @Get('orgs/:orgId/jobs')
  @RequireOrgPermissions(O.JOBS_READ)
  async list(
    @Param('orgId') orgId: string,
    @Query(new ZodPipe(jobListQuerySchema)) query: z.output<typeof jobListQuerySchema>,
  ) {
    return { data: await this.jobs.list(orgId, query.status) };
  }

  @Post('orgs/:orgId/jobs')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgPermissions(O.JOBS_WRITE)
  async create(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(jobSchema)) body: z.output<typeof jobSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.jobs.create(orgId, auth.user.id, body, requestMeta(req)) };
  }

  @Get('orgs/:orgId/jobs/:jobId')
  @RequireOrgPermissions(O.JOBS_READ)
  async get(@Param('orgId') orgId: string, @Param('jobId', uuid) jobId: string) {
    return { data: await this.jobs.get(orgId, jobId) };
  }

  @Put('orgs/:orgId/jobs/:jobId')
  @RequireOrgPermissions(O.JOBS_WRITE)
  async update(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('jobId', uuid) jobId: string,
    @Body(new ZodPipe(jobSchema)) body: z.output<typeof jobSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.jobs.update(orgId, jobId, auth.user.id, body, requestMeta(req)) };
  }

  /** publish needs jobs.publish; pause, resume and close need jobs.write. */
  @Post('orgs/:orgId/jobs/:jobId/actions')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.JOBS_WRITE)
  async act(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('jobId', uuid) jobId: string,
    @Body(new ZodPipe(jobActionSchema)) body: z.output<typeof jobActionSchema>,
    @Req() req: OrgRequest,
  ) {
    if (body.action === 'publish' && !req.orgAccess!.permissions.has(O.JOBS_PUBLISH)) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.TENANT_FORBIDDEN,
        'Your role cannot publish jobs.',
      );
    }
    return {
      data: await this.jobs.act(orgId, jobId, auth.user.id, body.action, requestMeta(req)),
    };
  }

  @Post('orgs/:orgId/discovery/candidates')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.CANDIDATES_SEARCH)
  async candidates(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(candidateDiscoverySchema)) body: z.output<typeof candidateDiscoverySchema>,
    @Req() req: OrgRequest,
  ) {
    return this.discovery.discoverCandidates(orgId, body, auth.user.id, requestMeta(req));
  }

  @Get('orgs/:orgId/candidates/:profileId')
  @RequireOrgPermissions(O.CANDIDATES_PROFILE_VIEW)
  async candidate(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('profileId', uuid) profileId: string,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.discovery.candidateForOrg(orgId, profileId, auth.user.id, requestMeta(req)),
    };
  }

  // --- Public discovery -------------------------------------------------------

  @Public()
  @Post('discovery/jobs')
  @HttpCode(HttpStatus.OK)
  discover(
    @Body(new ZodPipe(jobDiscoverySchema)) body: z.output<typeof jobDiscoverySchema>,
    @Req() req: AuthedRequest,
  ) {
    return this.discovery.discoverJobs(body, viewerId(req), requestMeta(req));
  }

  @Public()
  @Get('discovery/jobs/map')
  async map(
    @Query(new ZodPipe(mapBoundsSchema)) query: z.output<typeof mapBoundsSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.discovery.mapJobs(query, requestMeta(req)) };
  }

  /** Numbers, categories, areas and fresh jobs for the landing page. */
  @Public()
  @Get('stats/home')
  async home() {
    return { data: await this.homeStats.get() };
  }

  /** Places and categories that have landing pages, with live job counts. */
  @Public()
  @Get('browse')
  async browseIndex() {
    const [places, categories] = await Promise.all([
      this.browse.districts(),
      this.browse.categories(),
    ]);
    return { data: { places, categories } };
  }

  @Public()
  @Get('browse/places/:slug')
  async browsePlace(
    @Param('slug') slug: string,
    @Query(new ZodPipe(browsePageSchema)) query: z.output<typeof browsePageSchema>,
  ) {
    return { data: await this.browse.byDistrict(slug.toLowerCase(), query.page) };
  }

  @Public()
  @Get('browse/categories/:slug')
  async browseCategory(
    @Param('slug') slug: string,
    @Query(new ZodPipe(browsePageSchema)) query: z.output<typeof browsePageSchema>,
  ) {
    return { data: await this.browse.byCategory(slug.toLowerCase(), query.page) };
  }

  /** Live jobs and companies for the web sitemap. */
  @Public()
  @Get('sitemap')
  async sitemap() {
    return { data: await this.jobs.sitemapEntries() };
  }

  @Public()
  @Get('jobs/:jobId')
  async publicJob(@Param('jobId', uuid) jobId: string) {
    return { data: await this.jobs.getPublic(jobId) };
  }

  @Public()
  @Get('organizations/:slug/jobs')
  async organizationJobs(@Param('slug') slug: string) {
    return { data: await this.discovery.organizationJobs(slug.toLowerCase()) };
  }

  /** My match for a job (signed-in job seekers). Null without a profile. */
  @Get('jobs/:jobId/match')
  async match(@Auth() auth: AuthContext, @Param('jobId', uuid) jobId: string) {
    return { data: await this.discovery.matchForJob(jobId, auth.user.id) };
  }

  @Public()
  @Get('locations/search')
  async places(
    @Query(new ZodPipe(localitySearchSchema)) query: z.output<typeof localitySearchSchema>,
  ) {
    return { data: await this.geocoder.search(query.q) };
  }

  /** Town, region and country for a point, to fill in a form after "use my location". */
  @Public()
  @Get('locations/reverse')
  async reverse(
    @Query(new ZodPipe(reverseGeocodeSchema)) query: z.output<typeof reverseGeocodeSchema>,
  ) {
    return { data: await this.geocoder.reverse(query.lat, query.lng) };
  }

  /** The extra fields a platform admin added to every job, for the job form. */
  @Public()
  @Get('taxonomy/job-fields')
  async jobFields() {
    const sector = await this.prisma.sector.findUnique({
      where: { slug: 'jobs' },
      select: { config: true },
    });
    return { data: sectorFields(sector?.config) };
  }

  @Public()
  @Get('taxonomy/job-categories')
  async categories() {
    const data = await this.prisma.category.findMany({
      where: { isActive: true, sector: { slug: 'jobs' } },
      select: { id: true, slug: true, name: true },
      orderBy: { sortOrder: 'asc' },
    });
    return { data };
  }

  // --- Platform moderation ------------------------------------------------------

  @Get('admin/jobs')
  @RequirePermissions(P.LISTINGS_READ)
  async queue(
    @Query(new ZodPipe(adminJobListQuerySchema)) query: z.output<typeof adminJobListQuerySchema>,
  ) {
    return { data: await this.jobs.moderationQueue(query) };
  }

  @Post('admin/jobs/:jobId/decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(P.LISTINGS_MODERATE)
  async decide(
    @Auth() auth: AuthContext,
    @Param('jobId', uuid) jobId: string,
    @Body(new ZodPipe(jobDecisionSchema)) body: z.output<typeof jobDecisionSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.jobs.decide(jobId, auth.user.id, body, requestMeta(req));
  }
}
