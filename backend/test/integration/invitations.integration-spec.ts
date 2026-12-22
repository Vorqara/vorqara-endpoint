import request from 'supertest';

import {
  assertFixtureNamespaceAvailable,
  closeIntegrationHarness,
  createActor,
  createIntegrationHarness,
  createOrganization,
  ensureRole,
  expectHttpStatus,
  FixtureActor,
  FixtureOrganization,
  fixtureEmail,
  IntegrationHarness,
  loginActor,
} from './fixtures';

describe('PostgreSQL invitation integration', () => {
  let harness: IntegrationHarness | undefined;
  let organizationA: FixtureOrganization;
  let organizationB: FixtureOrganization;
  let adminA: FixtureActor;
  let adminB: FixtureActor;
  let restrictedA: FixtureActor;
  let adminTokenA: string;
  let adminTokenB: string;
  let restrictedTokenA: string;

  beforeAll(async () => {
    harness = await createIntegrationHarness('invitations');
    await assertFixtureNamespaceAvailable(harness, {
      organizations: ['alpha', 'beta'],
      users: [
        'admin_alpha',
        'admin_beta',
        'restricted_alpha',
        'invitee_beta',
        'invitee_lifecycle',
        'invitee_revoked',
        'invitee_concurrent',
      ],
      members: ['admin_alpha', 'admin_beta', 'restricted_alpha'],
    });
    await ensureRole(harness, 'VIEWER');

    organizationA = await createOrganization(harness, 'alpha');
    organizationB = await createOrganization(harness, 'beta');
    const adminPermissions = ['users:create', 'devices:read'];
    adminA = await createActor(harness, {
      name: 'admin_alpha',
      globalRole: 'ORG_ADMIN',
      organization: organizationA,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: adminPermissions,
    });
    adminB = await createActor(harness, {
      name: 'admin_beta',
      globalRole: 'ORG_ADMIN',
      organization: organizationB,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: adminPermissions,
    });
    restrictedA = await createActor(harness, {
      name: 'restricted_alpha',
      globalRole: 'ORG_ADMIN',
      organization: organizationA,
      membershipRole: `${harness.idPrefix}_NO_INVITATION_PERMISSIONS`,
    });
    adminTokenA = await loginActor(harness, adminA);
    adminTokenB = await loginActor(harness, adminB);
    restrictedTokenA = await loginActor(harness, restrictedA);
  });

  afterAll(async () => {
    await closeIntegrationHarness(harness);
  });

  async function issueInvitation(
    organization: FixtureOrganization,
    actorToken: string,
    email: string,
    role = 'VIEWER',
  ) {
    const response = await request(harness!.app.getHttpServer())
      .post(`/api/organizations/${organization.id}/invitations`)
      .set('Authorization', `Bearer ${actorToken}`)
      .set('x-organization-id', organization.id)
      .send({ email, role });
    if (
      response.status === 201 &&
      typeof response.body.id === 'string' &&
      !harness!.ledger.invitationIds.includes(response.body.id)
    ) {
      harness!.ledger.invitationIds.push(response.body.id);
    }
    return response;
  }

  async function acceptInvitation(token: string, email: string) {
    return request(harness!.app.getHttpServer())
      .post('/api/invitations/accept')
      .send({
        token,
        email,
        firstName: 'Invited',
        lastName: 'Member',
        password: 'integration-member-password',
      });
  }

  it('creates, lists, accepts, and replays a tenant-bound invitation without exposing its token', async () => {
    const email = fixtureEmail(harness!, 'invitee_lifecycle');
    const issued = await issueInvitation(
      organizationA,
      adminTokenA,
      email.toUpperCase(),
    );
    expectHttpStatus(issued, 201, 'Lifecycle invitation creation');
    expect(typeof issued.body.token).toBe('string');

    const invitation =
      await harness!.prisma.dashboardInvitation.findUniqueOrThrow({
        where: { id: issued.body.id },
      });
    expect(invitation.organizationId).toBe(organizationA.id);
    expect(invitation.email).toBe(email);
    expect(invitation.tokenHash).toBeTruthy();

    const listed = await request(harness!.app.getHttpServer())
      .get(`/api/organizations/${organizationA.id}/invitations`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id);
    expect(listed.status).toBe(200);
    const listing = JSON.stringify(listed.body);
    expect(listing.includes(issued.body.token)).toBe(false);
    expect(listing.includes(invitation.tokenHash)).toBe(false);

    const accepted = await acceptInvitation(
      issued.body.token,
      email.toUpperCase(),
    );
    expect(accepted.status).toBe(200);
    expect(typeof accepted.body.accessToken).toBe('string');

    const acceptedUser = await harness!.prisma.user.findUniqueOrThrow({
      where: { email },
    });
    harness!.ledger.userIds.push(acceptedUser.id);
    const membership =
      await harness!.prisma.organizationMember.findFirstOrThrow({
        where: {
          organizationId: organizationA.id,
          userId: acceptedUser.id,
        },
      });
    expect(membership.roleId).toBe(invitation.roleId);
    expect(membership.joinedAt).toBeTruthy();

    const acceptedInvitation =
      await harness!.prisma.dashboardInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      });
    expect(acceptedInvitation.status).toBe('ACCEPTED');
    expect(acceptedInvitation.acceptedByUserId).toBe(acceptedUser.id);

    const replay = await acceptInvitation(issued.body.token, email);
    expect(replay.status).toBe(400);
    const acceptedUsers = await harness!.prisma.user.count({
      where: { email },
    });
    expect(acceptedUsers).toBe(1);
  });

  it('enforces tenant authorization, role boundaries, and revocation', async () => {
    const betaInvitation = await issueInvitation(
      organizationB,
      adminTokenB,
      fixtureEmail(harness!, 'invitee_beta'),
    );
    expectHttpStatus(betaInvitation, 201, 'Beta-tenant invitation creation');
    const betaListing = await request(harness!.app.getHttpServer())
      .get(`/api/organizations/${organizationB.id}/invitations`)
      .set('Authorization', `Bearer ${adminTokenB}`)
      .set('x-organization-id', organizationB.id);
    expect(betaListing.status).toBe(200);
    expect(
      betaListing.body.some(
        (invitation: { id: string }) =>
          invitation.id === betaInvitation.body.id,
      ),
    ).toBe(true);

    const crossTenantList = await request(harness!.app.getHttpServer())
      .get(`/api/organizations/${organizationB.id}/invitations`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationB.id);
    expect(crossTenantList.status).toBe(403);

    const insufficientPermission = await issueInvitation(
      organizationA,
      restrictedTokenA,
      fixtureEmail(harness!, 'invitee_revoked'),
    );
    expect(insufficientPermission.status).toBe(403);

    const escalation = await issueInvitation(
      organizationA,
      adminTokenA,
      fixtureEmail(harness!, 'invitee_revoked'),
      'ORG_ADMIN',
    );
    expect(escalation.status).toBe(403);

    const revokedIssue = await issueInvitation(
      organizationA,
      adminTokenA,
      fixtureEmail(harness!, 'invitee_revoked'),
    );
    expectHttpStatus(revokedIssue, 201, 'Revocable invitation creation');
    const revoked = await request(harness!.app.getHttpServer())
      .post(
        `/api/organizations/${organizationA.id}/invitations/${revokedIssue.body.id}/revoke`,
      )
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id);
    expect(revoked.status).toBe(201);

    const deniedAcceptance = await acceptInvitation(
      revokedIssue.body.token,
      fixtureEmail(harness!, 'invitee_revoked'),
    );
    expect(deniedAcceptance.status).toBe(400);
    const persisted =
      await harness!.prisma.dashboardInvitation.findUniqueOrThrow({
        where: { id: revokedIssue.body.id },
      });
    expect(persisted.status).toBe('REVOKED');
    expect(persisted.activeKey).toBeNull();
  });

  it('allows only one concurrent invitation acceptance and rejects replay', async () => {
    const email = fixtureEmail(harness!, 'invitee_concurrent');
    const issued = await issueInvitation(organizationA, adminTokenA, email);
    expect(issued.status).toBe(201);

    const attempts = await Promise.all([
      acceptInvitation(issued.body.token, email),
      acceptInvitation(issued.body.token, email),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 200)).toHaveLength(
      1,
    );
    expect(attempts.filter((attempt) => attempt.status === 400)).toHaveLength(
      1,
    );

    const createdUser = await harness!.prisma.user.findUniqueOrThrow({
      where: { email },
    });
    harness!.ledger.userIds.push(createdUser.id);
    const replay = await acceptInvitation(issued.body.token, email);
    expect(replay.status).toBe(400);
    expect(await harness!.prisma.user.count({ where: { email } })).toBe(1);
    expect(
      await harness!.prisma.organizationMember.count({
        where: {
          organizationId: organizationA.id,
          userId: createdUser.id,
        },
      }),
    ).toBe(1);
  });
});
