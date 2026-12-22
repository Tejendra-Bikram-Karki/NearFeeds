import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { PrismaClient } from '@nearfeeds/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigModule } from '../src/config/config.module';
import { loadLocalEnvFile } from '../src/config/env';
import { Cleanup } from '../src/notifications/cleanup';
import { WORKER_PRISMA, workerPrismaProvider } from '../src/notifications/database.provider';

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY);

describe('daily cleanup', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaClient;

  beforeAll(async () => {
    loadLocalEnvFile();
    moduleRef = await Test.createTestingModule({
      imports: [ConfigModule],
      providers: [workerPrismaProvider, Cleanup],
    }).compile();
    prisma = moduleRef.get(WORKER_PRISMA);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await moduleRef.close();
  });

  it('deletes long-dead sessions and codes and keeps everything still in use', async () => {
    const user = await prisma.user.create({
      data: { email: `cleanup-${randomUUID()}@example.com`, fullName: 'Asha Lama' },
    });
    const hash = () => (randomUUID() + randomUUID()).replaceAll('-', '');
    const session = (expiresAt: Date, revokedAt: Date | null = null) =>
      prisma.userSession.create({
        data: { userId: user.id, tokenHash: hash(), expiresAt, revokedAt },
      });
    const code = (expiresAt: Date) =>
      prisma.userVerification.create({
        data: {
          userId: user.id,
          purpose: 'email_verification',
          channel: 'email',
          target: user.email!,
          codeHash: hash(),
          expiresAt,
        },
      });
    const live = await session(inDays(10));
    const recent = await session(inDays(-5));
    await session(inDays(-31));
    await session(inDays(10), inDays(-31));
    const freshCode = await code(inDays(-1));
    await code(inDays(-8));

    await moduleRef.get(Cleanup).run();

    const sessions = await prisma.userSession.findMany({ where: { userId: user.id } });
    expect(sessions.map((s) => s.id).sort()).toEqual([live.id, recent.id].sort());
    const codes = await prisma.userVerification.findMany({ where: { userId: user.id } });
    expect(codes.map((c) => c.id)).toEqual([freshCode.id]);
  });
});
