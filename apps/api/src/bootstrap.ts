import type { INestApplication } from '@nestjs/common';
import { API_PREFIX, APP_NAME } from '@nearfeeds/constants';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { floodGuard } from './common/flood-guard';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { API_CONFIG } from './config/config.module';
import type { ApiEnv } from './config/env';

/** Applies cross-cutting HTTP setup. Shared by main.ts and the integration tests. */
export function configureApp(app: INestApplication): ApiEnv {
  const config = app.get<ApiEnv>(API_CONFIG);

  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  // Behind reverse proxies in production (TRUST_PROXY_HOPS), so req.ip is the client.
  (app as NestExpressApplication).set(
    'trust proxy',
    config.NODE_ENV === 'production' ? config.TRUST_PROXY_HOPS : 'loopback',
  );
  if (config.RATE_LIMITS_ENABLED) app.use(floodGuard());
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: config.CORS_ORIGINS, credentials: true });
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  if (config.SWAGGER_ENABLED) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle(`${APP_NAME} API`)
        .setDescription('Versioned REST API. Errors use RFC 9457 problem details.')
        .setVersion('1')
        .build(),
    );
    SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs/openapi.json' });
  }

  return config;
}
