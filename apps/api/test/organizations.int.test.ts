import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  platformAdmin,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

describe('organizations, teams and verification', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  async function createOrg(client: Client, name = 'Himalayan Traders') {
    const res = await client
      .post('/orgs', { name, type: 'private_company', industry: 'Retail', size: 'size_11_50' })
      .then(expectStatus(201));
    return res.body.data as { id: string; slug: string };
  }

  function invitationToken(email: string): string {
    const message = h.outbox.messages.findLast((m) => m.to === email);
    const token = message?.text.match(/\/invitations\/([A-Za-z0-9_-]+)/)?.[1];
    if (!token) throw new Error(`No invitation sent to ${email}`);
    return token;
  }

  async function roleId(client: Client, orgId: string, key: string): Promise<string> {
    const roles = await client.get(`/orgs/${orgId}/roles`).then(expectStatus(200));
    return roles.body.data.find((r: { key: string }) => r.key === key).id;
  }

  it('makes the creator the owner and lists the organization for them', async () => {
    const { client } = await signUpAndLogin(h, 'founder');
    const name = `Everest Momo House ${randomUUID().slice(0, 6)}`;
    const base = name.toLowerCase().replaceAll(' ', '-');
    const org = await createOrg(client, name);
    expect(org.slug).toBe(base);

    const again = await createOrg(client, name);
    expect(again.slug).toBe(`${base}-2`);

    const mine = await client.get('/me/organizations').then(expectStatus(200));
    expect(mine.body.data.map((o: { slug: string }) => o.slug)).toEqual([base, `${base}-2`]);
    const detail = await client.get(`/orgs/${org.id}`).then(expectStatus(200));
    expect(detail.body.data.me.isOwner).toBe(true);
    expect(detail.body.data.me.permissions).toContain('org.ownership.transfer');
    expect(detail.body.data.verification).toBe('unverified');

    const audit = await h.prisma.auditLog.findFirst({
      where: { action: 'org.created', targetId: org.id },
    });
    expect(audit?.organizationId).toBe(org.id);
  });

  it('keeps organizations isolated: outsiders get 404 for everything', async () => {
    const owner = await signUpAndLogin(h, 'tenant-a');
    const outsider = await signUpAndLogin(h, 'tenant-b');
    const org = await createOrg(owner.client);

    for (const res of [
      await outsider.client.get(`/orgs/${org.id}`),
      await outsider.client.get(`/orgs/${org.id}/branches`),
      await outsider.client.get(`/orgs/${org.id}/members`),
      await outsider.client.send('post', `/orgs/${org.id}/branches`, {
        name: 'Sneaky',
        location: PLACES.basantapur,
      }),
    ]) {
      expect(res.status).toBe(404);
    }
    // The public page is open to anyone and hides private details.
    const pub = await new Client(h.app).get(`/organizations/${org.slug}`).then(expectStatus(200));
    expect(pub.body.data).not.toHaveProperty('panNumber');
    expect(pub.body.data).not.toHaveProperty('phone');
  });

  it('stores branch locations as points and never returns coordinates', async () => {
    const { client } = await signUpAndLogin(h, 'branches');
    const org = await createOrg(client);
    const first = await client
      .post(`/orgs/${org.id}/branches`, { name: 'Basantapur outlet', location: PLACES.basantapur })
      .then(expectStatus(201));
    expect(first.body.data.isHeadquarters).toBe(true);
    expect(JSON.stringify(first.body)).not.toMatch(/"lat"|"lng"|27\.70|85\.30/);
    expect(first.body.data.location.municipality).toBe('Kathmandu');

    const second = await client
      .post(`/orgs/${org.id}/branches`, {
        name: 'Balkot outlet',
        location: { ...PLACES.balkot, source: 'map_pin' },
        isHeadquarters: true,
      })
      .then(expectStatus(201));
    const list = await client.get(`/orgs/${org.id}/branches`).then(expectStatus(200));
    expect(list.body.data.filter((b: { isHeadquarters: boolean }) => b.isHeadquarters)).toEqual([
      expect.objectContaining({ id: second.body.data.id }),
    ]);

    const [row] = await h.prisma.$queryRaw<{ m: number }[]>`
      SELECT ST_Distance(a.point, b.point) AS m
      FROM org.branches x JOIN geo.locations a ON a.id = x.location_id,
           org.branches y JOIN geo.locations b ON b.id = y.location_id
      WHERE x.id = ${first.body.data.id}::uuid AND y.id = ${second.body.data.id}::uuid`;
    expect(row!.m).toBeGreaterThan(5_000);
    expect(row!.m).toBeLessThan(8_000);

    // NearFeeds works worldwide: a branch abroad keeps the country it was given,
    // and one without a country takes it from the nearest known town.
    const delhi = await client
      .post(`/orgs/${org.id}/branches`, {
        name: 'Delhi',
        location: { lat: 28.61, lng: 77.2, source: 'manual', countryCode: 'IN' },
      })
      .then(expectStatus(201));
    expect(delhi.body.data.location.countryCode).toBe('IN');
    const london = await client
      .post(`/orgs/${org.id}/branches`, {
        name: 'London',
        location: { lat: 51.51, lng: -0.12, source: 'manual' },
      })
      .then(expectStatus(201));
    expect(london.body.data.location.countryCode).toBe('GB');
    expect(first.body.data.location.countryCode).toBe('NP');
    const bad = await client.post(`/orgs/${org.id}/branches`, {
      name: 'Nowhere',
      location: { lat: 1, lng: 1, source: 'manual', countryCode: 'ZZ' },
    });
    expect(bad.status).toBe(422);

    // A branch with a job on it stays, with a reason instead of a server error.
    const user = await h.prisma.user.findFirstOrThrow({
      where: { memberships: { some: { organizationId: org.id } } },
    });
    const sector = await h.prisma.sector.findFirstOrThrow({ where: { slug: 'jobs' } });
    const post = await h.prisma.listing.create({
      data: {
        organizationId: org.id,
        branchId: first.body.data.id,
        sectorId: sector.id,
        createdById: user.id,
        title: 'Barista',
        description: 'Makes coffee.',
      },
    });
    const kept = await client.delete(`/orgs/${org.id}/branches/${first.body.data.id}`);
    expect(kept.status).toBe(409);
    expect(kept.body.detail).toContain('Basantapur outlet still has 1 job or listing.');
    await h.prisma.listing.delete({ where: { id: post.id } });

    await client.delete(`/orgs/${org.id}/branches/${first.body.data.id}`).then(expectStatus(204));
  });

  it('invites a teammate by email; the role limits what they can do', async () => {
    const owner = await signUpAndLogin(h, 'inviter');
    const org = await createOrg(owner.client);
    const recruiter = await signUpAndLogin(h, 'recruiter');
    const stranger = await signUpAndLogin(h, 'stranger');

    const recruiterRole = await roleId(owner.client, org.id, 'recruiter');
    await owner.client
      .post(`/orgs/${org.id}/invitations`, { email: recruiter.email, roleId: recruiterRole })
      .then(expectStatus(201));
    const token = invitationToken(recruiter.email);

    const preview = await new Client(h.app).get(`/invitations/${token}`).then(expectStatus(200));
    expect(preview.body.data.role.key).toBe('recruiter');

    expect((await stranger.client.post(`/invitations/${token}/accept`)).status).toBe(403);
    await recruiter.client.post(`/invitations/${token}/accept`).then(expectStatus(200));
    expect((await recruiter.client.post(`/invitations/${token}/accept`)).status).toBe(404);

    await recruiter.client.get(`/orgs/${org.id}/branches`).then(expectStatus(200));
    const edit = await recruiter.client.send('post', `/orgs/${org.id}/invitations`, {
      email: 'x@example.com',
      roleId: recruiterRole,
    });
    expect(edit.status).toBe(403);
    expect(edit.body.code).toBe('TENANT_FORBIDDEN');

    const members = await owner.client.get(`/orgs/${org.id}/members`).then(expectStatus(200));
    expect(members.body.data).toHaveLength(2);
    const ownerMember = members.body.data.find(
      (m: { user: { email: string } }) => m.user.email === owner.email,
    );

    // Nobody can be given the owner role, and the owner cannot be removed or demoted.
    const ownerRole = await roleId(owner.client, org.id, 'owner');
    const recruiterMember = members.body.data.find(
      (m: { user: { email: string } }) => m.user.email === recruiter.email,
    );
    expect(
      (
        await owner.client.put(`/orgs/${org.id}/members/${recruiterMember.id}/roles`, {
          roleIds: [ownerRole],
        })
      ).status,
    ).toBe(403);
    expect((await owner.client.delete(`/orgs/${org.id}/members/${ownerMember.id}`)).status).toBe(
      403,
    );

    // A member can leave.
    await recruiter.client
      .delete(`/orgs/${org.id}/members/${recruiterMember.id}`)
      .then(expectStatus(204));
    expect((await recruiter.client.get(`/orgs/${org.id}`)).status).toBe(404);
  });

  it('supports custom roles and ownership transfer with password confirmation', async () => {
    const owner = await signUpAndLogin(h, 'transfer-owner');
    const org = await createOrg(owner.client);
    const colleague = await signUpAndLogin(h, 'transfer-to');

    const custom = await owner.client
      .post(`/orgs/${org.id}/roles`, {
        name: 'Branch coordinator',
        permissions: ['org.branches.read', 'org.branches.manage'],
      })
      .then(expectStatus(201));
    const bad = await owner.client.post(`/orgs/${org.id}/roles`, {
      name: 'Sneaky',
      permissions: ['org.ownership.transfer'],
    });
    expect(bad.status).toBe(422);

    await owner.client
      .post(`/orgs/${org.id}/invitations`, { email: colleague.email, roleId: custom.body.data.id })
      .then(expectStatus(201));
    await colleague.client
      .post(`/invitations/${invitationToken(colleague.email)}/accept`)
      .then(expectStatus(200));
    await colleague.client
      .post(`/orgs/${org.id}/branches`, { name: 'New branch', location: PLACES.basantapur })
      .then(expectStatus(201));
    expect((await owner.client.delete(`/orgs/${org.id}/roles/${custom.body.data.id}`)).status).toBe(
      409,
    );

    const members = await owner.client.get(`/orgs/${org.id}/members`).then(expectStatus(200));
    const target = members.body.data.find(
      (m: { user: { email: string } }) => m.user.email === colleague.email,
    );
    expect(
      (
        await owner.client.post(`/orgs/${org.id}/ownership`, {
          memberId: target.id,
          password: 'wrong password',
        })
      ).status,
    ).toBe(403);
    await owner.client
      .post(`/orgs/${org.id}/ownership`, { memberId: target.id, password: owner.password })
      .then(expectStatus(204));

    const mine = await owner.client.get(`/orgs/${org.id}`).then(expectStatus(200));
    expect(mine.body.data.me.roles.map((r: { key: string }) => r.key)).toEqual(['org_admin']);
    const theirs = await colleague.client.get(`/orgs/${org.id}`).then(expectStatus(200));
    expect(theirs.body.data.me.isOwner).toBe(true);
  });

  it('verifies an employer: documents, review, badge, and reset when legal details change', async () => {
    const owner = await signUpAndLogin(h, 'verify-owner');
    const org = await createOrg(owner.client);
    await owner.client.patch(`/orgs/${org.id}`, { panNumber: '123456789' });

    const wrongType = await owner.client.post('/documents/upload-url', {
      kind: 'verification',
      organizationId: org.id,
      fileName: 'certificate.exe',
      contentType: 'application/x-msdownload',
      sizeBytes: 100,
    });
    expect(wrongType.status).toBe(422);

    const doc = await uploadDocument(owner.client, {
      kind: 'verification',
      organizationId: org.id,
      fileName: 'registration-certificate.pdf',
      contentType: 'application/pdf',
    });
    await owner.client
      .post(`/orgs/${org.id}/verification-requests`, {
        documentIds: [doc.id],
        note: 'Company registration and PAN',
      })
      .then(expectStatus(201));
    expect((await owner.client.get(`/orgs/${org.id}`)).body.data.verification).toBe('pending');

    const outsider = await signUpAndLogin(h, 'doc-outsider');
    expect((await outsider.client.get(`/documents/${doc.id}/download-url`)).status).toBe(404);

    const officer = await platformAdmin(h, 'verification_officer');
    const queue = await officer.client.get('/admin/verification-requests').then(expectStatus(200));
    const request = queue.body.data.find(
      (r: { organization: { id: string } }) => r.organization.id === org.id,
    );
    expect(request.documents).toHaveLength(1);

    const link = await officer.client
      .get(`/documents/${doc.id}/download-url`)
      .then(expectStatus(200));
    const file = await fetch(link.body.data.url);
    expect(await file.text()).toContain('%PDF');
    expect(
      await h.prisma.auditLog.count({
        where: { action: 'admin.document_viewed', targetId: doc.id },
      }),
    ).toBe(1);

    expect(
      (
        await officer.client.post(`/admin/verification-requests/${request.id}/decision`, {
          decision: 'rejected',
        })
      ).status,
    ).toBe(400);
    await officer.client
      .post(`/admin/verification-requests/${request.id}/decision`, { decision: 'approved' })
      .then(expectStatus(204));
    expect((await owner.client.get(`/orgs/${org.id}`)).body.data.verification).toBe('verified');

    // Changing the PAN after verification removes the badge.
    const changed = await owner.client
      .patch(`/orgs/${org.id}`, { panNumber: '987654321' })
      .then(expectStatus(200));
    expect(changed.body.data.verification).toBe('unverified');
  });

  it('makes a suspended organization read-only for its members', async () => {
    const owner = await signUpAndLogin(h, 'suspend-owner');
    const org = await createOrg(owner.client);
    const admin = await platformAdmin(h, 'operations_manager');
    await admin.client
      .post(`/admin/organizations/${org.id}/status`, {
        status: 'suspended',
        reason: 'Fake listings',
      })
      .then(expectStatus(200));

    await owner.client.get(`/orgs/${org.id}`).then(expectStatus(200));
    const write = await owner.client.post(`/orgs/${org.id}/branches`, {
      name: 'Blocked',
      location: PLACES.basantapur,
    });
    expect(write.status).toBe(403);
    expect((await new Client(h.app).get(`/organizations/${org.slug}`)).status).toBe(404);
  });
});
