import { describe, expect, it } from 'vitest';
import {
  ORGANIZATION_PERMISSIONS,
  ORGANIZATION_ROLE_DEFINITIONS,
  PERMISSION_DESCRIPTIONS,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLE_DEFINITIONS,
} from '../src';

describe('permission catalogue', () => {
  it('describes every permission exactly once', () => {
    const keys = [
      ...Object.values(PLATFORM_PERMISSIONS),
      ...Object.values(ORGANIZATION_PERMISSIONS),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(PERMISSION_DESCRIPTIONS).sort()).toEqual([...keys].sort());
  });

  it('seeds 8 platform and 7 organization roles that use only their own scope', () => {
    expect(PLATFORM_ROLE_DEFINITIONS).toHaveLength(8);
    expect(ORGANIZATION_ROLE_DEFINITIONS).toHaveLength(7);
    for (const role of PLATFORM_ROLE_DEFINITIONS) {
      for (const p of role.permissions) expect(p.startsWith('platform.')).toBe(true);
    }
    for (const role of ORGANIZATION_ROLE_DEFINITIONS) {
      for (const p of role.permissions) expect(p.startsWith('platform.')).toBe(false);
    }
  });

  it('keeps charging activation behind two different roles', () => {
    const holders = (key: string) =>
      PLATFORM_ROLE_DEFINITIONS.filter((r) => (r.permissions as string[]).includes(key)).map(
        (r) => r.key,
      );
    expect(holders(PLATFORM_PERMISSIONS.BILLING_ACTIVATE)).toEqual(['super_admin']);
    expect(holders(PLATFORM_PERMISSIONS.BILLING_APPROVE_ACTIVATION)).toEqual(['finance_admin']);
    expect(holders(PLATFORM_PERMISSIONS.ROLES_ASSIGN)).toEqual(['super_admin']);
  });

  it('keeps candidate personal data away from viewers', () => {
    const viewer = ORGANIZATION_ROLE_DEFINITIONS.find((r) => r.key === 'viewer');
    expect(viewer?.permissions).not.toContain(ORGANIZATION_PERMISSIONS.CANDIDATES_PROFILE_VIEW);
    expect(viewer?.permissions).not.toContain(ORGANIZATION_PERMISSIONS.CANDIDATES_RESUME_VIEW);
  });
});
