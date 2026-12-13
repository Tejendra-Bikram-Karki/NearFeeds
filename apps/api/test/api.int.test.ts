import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PROBLEM_CONTENT_TYPE, REQUEST_ID_HEADER } from '@nearfeeds/constants';
import { problemDetailsSchema } from '@nearfeeds/validation';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadLocalEnvFile } from '../src/config/env';

/** Boots the real API against PostGIS and Redis (docker compose or CI services). */
describe('API foundation', () => {
  let app: INestApplication;

  beforeAll(async () => {
    loadLocalEnvFile();
    process.env['SWAGGER_ENABLED'] = 'true';
    process.env['LOG_LEVEL'] = 'warn';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports liveness and echoes a valid request ID', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set(REQUEST_ID_HEADER, 'test-request-0001')
      .expect(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
    expect(res.headers[REQUEST_ID_HEADER]).toBe('test-request-0001');
  });

  it('replaces a malformed request ID with a generated one', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set(REQUEST_ID_HEADER, 'bad id with spaces')
      .expect(200);
    expect(res.headers[REQUEST_ID_HEADER]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reports database (with PostGIS) and Redis as ready', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready');
    expect([200]).toContain(res.status);
    expect(res.body.data.checks.database.status).toBe('up');
    expect(res.body.data.checks.database.postgis).toMatch(/^3\./);
    expect(res.body.data.checks.redis.status).toBe('up');
    expect(['ok', 'degraded']).toContain(res.body.data.status);
  });

  it('returns RFC 9457 problem details for unknown routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .set(REQUEST_ID_HEADER, 'test-request-0002')
      .expect(404);
    expect(res.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
    const problem = problemDetailsSchema.parse(res.body);
    expect(problem.code).toBe('NOT_FOUND');
    expect(problem.requestId).toBe('test-request-0002');
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer()).get('/docs/openapi.json').expect(200);
    expect(res.body.paths).toHaveProperty('/api/v1/health/ready');
  });

  it('sets security headers', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
