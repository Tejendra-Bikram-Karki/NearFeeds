import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loggableUrl } from './common/loggable-url';
import { resolveRequestId } from './common/request-id';
import { API_CONFIG, ConfigModule } from './config/config.module';
import type { ApiEnv } from './config/env';
import { ApplicationsModule } from './applications/applications.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuditModule } from './audit/audit.module';
import { FeedModule } from './feed/feed.module';
import { WalkModule } from './walk/walk.module';
import { EventsModule } from './events/events.module';
import { EarnModule } from './earn/earn.module';
import { MessagesModule } from './messages/messages.module';
import { PeopleModule } from './people/people.module';
import { BillingModule } from './billing/billing.module';
import { PlatformModule } from './platform/platform.module';
import { ModerationModule } from './moderation/moderation.module';
import { HealthModule } from './health/health.module';
import { IdentityModule } from './identity/identity.module';
import { JobsModule } from './jobs/jobs.module';
import { SectorsModule } from './sectors/sectors.module';
import { ListingsModule } from './listings/listings.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { DatabaseModule } from './infrastructure/database.module';
import { MessagingModule } from './infrastructure/messaging/messaging.module';
import { RedisModule } from './infrastructure/redis.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [API_CONFIG],
      useFactory: (config: ApiEnv) => ({
        pinoHttp: {
          level: config.LOG_LEVEL,
          genReqId: resolveRequestId,
          customProps: () => ({ service: 'api' }),
          // Keep request logs short; never log bodies, full headers, link tokens
          // or where someone is searching from.
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({
              id: req.id,
              method: req.method,
              url: loggableUrl(req.url),
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
          redact: {
            paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
            censor: '[redacted]',
          },
          // Liveness probes would otherwise flood the logs.
          autoLogging: { ignore: (req) => req.url?.endsWith('/health/live') ?? false },
          ...(config.NODE_ENV === 'development'
            ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
            : {}),
        },
      }),
    }),
    DatabaseModule,
    RedisModule,
    MessagingModule,
    AuditModule,
    NotificationsModule,
    PlatformModule,
    BillingModule,
    HealthModule,
    IdentityModule,
    OrganizationsModule,
    JobsModule,
    SectorsModule,
    ListingsModule,
    ApplicationsModule,
    FeedModule,
    WalkModule,
    EventsModule,
    EarnModule,
    MessagesModule,
    PeopleModule,
    ModerationModule,
  ],
})
export class AppModule {}
