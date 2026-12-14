import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, expectStatus, type Harness, signUpAndLogin } from './support/harness';

describe('employer mode', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('is off for new members, can be turned on, and is on for anyone in a team', async () => {
    const a = await signUpAndLogin(h, 'pref-seeker');
    const me = await a.client.get('/me').then(expectStatus(200));
    expect(me.body.data).toMatchObject({
      employerMode: false,
      isEmployer: false,
      organizationCount: 0,
    });

    await a.client.patch('/me/preferences', { employerMode: true }).then(expectStatus(200));
    expect((await a.client.get('/me')).body.data.isEmployer).toBe(true);
    await a.client.patch('/me/preferences', { employerMode: false }).then(expectStatus(200));
    expect((await a.client.get('/me')).body.data.isEmployer).toBe(false);
    expect((await a.client.patch('/me/preferences', { employerMode: 'yes' })).status).toBe(422);

    // Creating an organization turns it on.
    await a.client.post('/orgs', { name: 'Pref Traders' }).then(expectStatus(201));
    expect((await a.client.get('/me')).body.data).toMatchObject({
      employerMode: true,
      isEmployer: true,
      organizationCount: 1,
    });
  });
});
