import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import {
  adminEventDecisionSchema,
  adminEventsQuerySchema,
  adminOrganizerDecisionSchema,
  confirmOrderSchema,
  eventCancelSchema,
  eventCheckInSchema,
  eventCheckoutSchema,
  eventInputSchema,
  eventParticipantsQuerySchema,
  eventRegistrationSchema,
  eventResponseSchema,
  eventSearchSchema,
  payOrderSchema,
} from '@nearfeeds/validation';
import type { Response } from 'express';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { BillingService } from '../billing/billing.service';
import { RateLimitService } from '../common/rate-limit.service';
import { requestMeta } from '../common/request-context';
import { XLSX_CONTENT_TYPE } from '../common/xlsx';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { EventsService } from './events.service';

const uuid = new ParseUUIDPipe();

function viewerId(req: AuthedRequest): string | null {
  const auth = req.auth;
  if (!auth || (auth.mfaEnabled && !auth.mfaVerified)) return null;
  return auth.user.id;
}

type EventBody = z.output<typeof eventInputSchema>;
type ParticipantsQuery = z.output<typeof eventParticipantsQuerySchema>;

/** Events on Explore. Every route is 404 until an admin opens the Events sector. */
@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Public()
  @Get()
  async search(@Query(new ZodPipe(eventSearchSchema)) query: z.output<typeof eventSearchSchema>) {
    await this.events.requireOpen();
    return this.events.search(query);
  }

  @Public()
  @Get('latest')
  async latest() {
    await this.events.requireOpen();
    return this.events.latest();
  }

  @Get('mine')
  async mine(@Auth() auth: AuthContext) {
    await this.events.requireOpen();
    return { data: await this.events.mine(auth.user.id) };
  }

  @Get('responses/mine')
  async myResponses(@Auth() auth: AuthContext) {
    await this.events.requireOpen();
    return { data: await this.events.myResponses(auth.user.id) };
  }

  @Public()
  @Get('media/:documentId')
  @Header('cache-control', 'private, max-age=300')
  async media(
    @Param('documentId', uuid) documentId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    res.redirect(302, await this.events.posterImage(documentId, viewerId(req)));
  }

  @Post()
  async create(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(eventInputSchema)) body: EventBody,
    @Req() req: AuthedRequest,
  ) {
    await this.events.requireOpen();
    return { data: await this.events.create(auth.user, body, requestMeta(req)) };
  }

  @Public()
  @Get(':eventId')
  async get(@Param('eventId', uuid) eventId: string, @Req() req: AuthedRequest) {
    await this.events.requireOpen();
    return { data: await this.events.publicEvent(eventId, viewerId(req)) };
  }

  @Get(':eventId/manage')
  async manage(@Auth() auth: AuthContext, @Param('eventId', uuid) eventId: string) {
    await this.events.requireOpen();
    return { data: await this.events.manage(auth.user.id, eventId) };
  }

  @Put(':eventId')
  async update(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodPipe(eventInputSchema)) body: EventBody,
    @Req() req: AuthedRequest,
  ) {
    await this.events.requireOpen();
    return { data: await this.events.update(auth.user, eventId, body, requestMeta(req)) };
  }

  @Delete(':eventId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Auth() auth: AuthContext, @Param('eventId', uuid) eventId: string) {
    await this.events.remove(auth.user, eventId);
  }

  @Post(':eventId/submit')
  @HttpCode(HttpStatus.OK)
  async submit(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.events.requireOpen();
    return { data: await this.events.submit(auth.user, eventId, requestMeta(req)) };
  }

  @Post(':eventId/checkout')
  async checkout(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodPipe(eventCheckoutSchema)) body: z.output<typeof eventCheckoutSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.events.requireOpen();
    return {
      data: await this.events.checkout(
        auth.user,
        eventId,
        body.idempotencyKey,
        requestMeta(req),
        body.currency,
      ),
    };
  }

  @Patch(':eventId/registration')
  async registration(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodPipe(eventRegistrationSchema)) body: z.output<typeof eventRegistrationSchema>,
  ) {
    return { data: await this.events.setRegistration(auth.user, eventId, body.open) };
  }

  @Post(':eventId/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodPipe(eventCancelSchema)) body: z.output<typeof eventCancelSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.events.cancel(auth.user, eventId, body.reason, requestMeta(req)) };
  }

  @Put(':eventId/response')
  async respond(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodPipe(eventResponseSchema)) body: z.output<typeof eventResponseSchema>,
  ) {
    await this.events.requireOpen();
    return { data: await this.events.respond(auth.user, eventId, body) };
  }

  @Delete(':eventId/response')
  async withdraw(@Auth() auth: AuthContext, @Param('eventId', uuid) eventId: string) {
    return { data: await this.events.withdraw(auth.user, eventId) };
  }

  @Get(':eventId/participants')
  async participants(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Query(new ZodPipe(eventParticipantsQuerySchema)) query: ParticipantsQuery,
  ) {
    return this.events.participants(auth.user.id, eventId, query);
  }

  @Get(':eventId/participants/export')
  async export(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Query(new ZodPipe(eventParticipantsQuerySchema)) query: ParticipantsQuery,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    const { file, fileName } = await this.events.exportParticipants(
      auth.user,
      eventId,
      query,
      requestMeta(req),
    );
    res
      .status(200)
      .set({
        'content-type': XLSX_CONTENT_TYPE,
        'content-disposition': `attachment; filename="${fileName}"`,
        'cache-control': 'no-store',
      })
      .send(file);
  }

  @Patch(':eventId/participants/:attendeeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async checkIn(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Param('attendeeId', uuid) attendeeId: string,
    @Body(new ZodPipe(eventCheckInSchema)) body: z.output<typeof eventCheckInSchema>,
  ) {
    await this.events.checkIn(auth.user.id, eventId, attendeeId, body.attended);
  }
}

/** A person's own orders: event hosting fees paid without an organization. */
@ApiTags('Billing')
@Controller('me/billing/orders')
export class MyOrdersController {
  constructor(
    private readonly billing: BillingService,
    private readonly limits: RateLimitService,
  ) {}

  @Get(':orderId')
  async order(@Auth() auth: AuthContext, @Param('orderId', uuid) orderId: string) {
    return { data: await this.billing.getOrder({ userId: auth.user.id }, orderId) };
  }

  @Post(':orderId/pay')
  @HttpCode(HttpStatus.OK)
  async pay(
    @Auth() auth: AuthContext,
    @Param('orderId', uuid) orderId: string,
    @Body(new ZodPipe(payOrderSchema)) body: z.output<typeof payOrderSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.limits.consume('pay', auth.user.id, [30, 600]);
    return {
      data: await this.billing.pay(
        auth.user,
        { userId: auth.user.id },
        orderId,
        body,
        requestMeta(req),
      ),
    };
  }

  @Post(':orderId/confirm')
  @HttpCode(HttpStatus.OK)
  async confirm(
    @Auth() auth: AuthContext,
    @Param('orderId', uuid) orderId: string,
    @Body(new ZodPipe(confirmOrderSchema)) body: z.output<typeof confirmOrderSchema>,
  ) {
    await this.limits.consume('confirm', auth.user.id, [60, 600]);
    return { data: await this.billing.confirm({ userId: auth.user.id }, orderId, body) };
  }

  @Post(':orderId/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Auth() auth: AuthContext,
    @Param('orderId', uuid) orderId: string,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.billing.cancel(
        { userId: auth.user.id },
        orderId,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }
}

@ApiTags('Admin')
@Controller('admin/events')
export class AdminEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @RequirePermissions(P.LISTINGS_READ)
  async list(
    @Query(new ZodPipe(adminEventsQuerySchema)) query: z.output<typeof adminEventsQuerySchema>,
  ) {
    return this.events.adminList(query);
  }

  @Post(':eventId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.LISTINGS_MODERATE)
  async decide(
    @Auth() auth: AuthContext,
    @Param('eventId', uuid) eventId: string,
    @Body(new ZodPipe(adminEventDecisionSchema)) body: z.output<typeof adminEventDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.events.adminDecide(auth.user.id, eventId, body, requestMeta(req)) };
  }

  @Get('organizers')
  @RequirePermissions(P.LISTINGS_READ)
  async organizers() {
    return { data: await this.events.adminOrganizers() };
  }

  @Post('organizers/:userId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.LISTINGS_MODERATE)
  async decideOrganizer(
    @Auth() auth: AuthContext,
    @Param('userId', uuid) userId: string,
    @Body(new ZodPipe(adminOrganizerDecisionSchema))
    body: z.output<typeof adminOrganizerDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.events.adminDecideOrganizer(auth.user.id, userId, body, requestMeta(req)),
    };
  }
}
