import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { describe, expect, it } from 'vitest';
import { ProblemException } from '../common/problem-details';
import { ForModule, ModuleGuard } from './module.guard';
import { SettingsService } from './settings.service';

function service(settings: Record<string, unknown>, flags: Record<string, boolean>) {
  const prisma = {
    systemSetting: {
      findMany: async () => Object.entries(settings).map(([key, value]) => ({ key, value })),
    },
    featureFlag: {
      findMany: async () => Object.entries(flags).map(([key, enabled]) => ({ key, enabled })),
    },
  } as unknown as PrismaClient;
  return new SettingsService(prisma);
}

describe('SettingsService', () => {
  it('treats a module without a flag as on', async () => {
    const s = service({}, {});
    expect(await s.moduleEnabled('feed')).toBe(true);
    expect((await s.publicConfig()).modules).toEqual({ feed: true, messages: true });
  });

  it('reads switched-off modules, the search limit and the announcement', async () => {
    const s = service(
      { 'discovery.max_radius_km': 250, 'site.announcement': '  Back soon  ' },
      { 'modules.messages': false },
    );
    expect(await s.publicConfig()).toEqual({
      modules: { feed: true, messages: false },
      maxSearchRadiusKm: 250,
      announcement: 'Back soon',
      payments: false,
    });
  });

  it('keeps tuned numbers inside their allowed range', async () => {
    const s = service({ 'discovery.max_radius_km': 99_999, 'earn.ad_every': 0 }, {});
    expect(await s.maxSearchRadiusKm()).toBe(1000);
    expect(await s.bounded('earn.ad_every', 4)).toBe(2);
    expect(await service({}, {}).maxSearchRadiusKm()).toBe(500);
  });
});

describe('ModuleGuard', () => {
  class Feed {
    @ForModule('feed')
    list() {}
    open() {}
  }
  const context = (handler: () => void) =>
    ({ getHandler: () => handler, getClass: () => Feed }) as unknown as ExecutionContext;

  it('blocks routes of a switched-off module with MODULE_DISABLED', async () => {
    const guard = new ModuleGuard(new Reflector(), service({}, { 'modules.feed': false }));
    await expect(guard.canActivate(context(Feed.prototype.list))).rejects.toSatisfy(
      (e: unknown) => e instanceof ProblemException && e.code === ERROR_CODES.MODULE_DISABLED,
    );
    expect(await guard.canActivate(context(Feed.prototype.open))).toBe(true);
  });

  it('lets everything through while the module is on', async () => {
    const guard = new ModuleGuard(new Reflector(), service({}, {}));
    expect(await guard.canActivate(context(Feed.prototype.list))).toBe(true);
  });
});
