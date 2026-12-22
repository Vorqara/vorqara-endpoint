import { randomUUID } from 'node:crypto';
import request from 'supertest';

import {
  assertFixtureNamespaceAvailable,
  closeIntegrationHarness,
  createActor,
  createEnrollmentToken,
  createIntegrationHarness,
  createOperationId,
  createOrganization,
  enrollEndpoint,
  FixtureActor,
  FixtureOrganization,
  IntegrationHarness,
  loginActor,
} from './fixtures';

describe('PostgreSQL audit and transaction integration', () => {
  let harness: IntegrationHarness | undefined;
  let organizationA: FixtureOrganization;
  let organizationB: FixtureOrganization;
  let adminA: FixtureActor;
  let adminB: FixtureActor;
  let adminTokenA: string;
  let adminTokenB: string;

  beforeAll(async () => {
    harness = await createIntegrationHarness('audit-transactions');
    await assertFixtureNamespaceAvailable(harness, {
      organizations: ['alpha', 'beta'],
      users: ['admin_alpha', 'admin_beta'],
      members: ['admin_alpha', 'admin_beta'],
    });
    organizationA = await createOrganization(harness, 'alpha');
    organizationB = await createOrganization(harness, 'beta');
    const permissions = [
      'devices:create',
      'devices:read',
      'security-audit:read',
    ];
    adminA = await createActor(harness, {
      name: 'admin_alpha',
      globalRole: 'ORG_ADMIN',
      organization: organizationA,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: permissions,
    });
    adminB = await createActor(harness, {
      name: 'admin_beta',
      globalRole: 'ORG_ADMIN',
      organization: organizationB,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: permissions,
    });
    adminTokenA = await loginActor(harness, adminA);
    adminTokenB = await loginActor(harness, adminB);
  });

  afterAll(async () => {
    await closeIntegrationHarness(harness);
  });

  async function enrollForAudit(
    organization: FixtureOrganization,
    actorToken: string,
    label: string,
  ) {
    const token = await createEnrollmentToken(
      harness!,
      organization.id,
      actorToken,
      { name: `audit-${label}`, maxUses: 1 },
    );
    const operationId = await createOperationId(harness!, 'enrollment');
    const enrolled = await enrollEndpoint(harness!, token.rawToken, {
      operationId,
      hostname: `HOST-AUDIT-${label}`,
      serialNumber: `AUDIT-${label.toUpperCase()}`,
    });
    expect(enrolled.status).toBe(201);
    return {
      token,
      endpointId: enrolled.body.endpointId as string,
      deviceSecret: enrolled.body.deviceSecret as string,
    };
  }

  it('persists tenant-scoped audit events and excludes enrollment secrets', async () => {
    const enrollmentA = await enrollForAudit(
      organizationA,
      adminTokenA,
      'alpha',
    );
    const enrollmentB = await enrollForAudit(
      organizationB,
      adminTokenB,
      'beta',
    );

    const eventsA = await harness!.prisma.securityAuditEvent.findMany({
      where: { organizationId: organizationA.id },
    });
    expect(
      eventsA.some(
        (event) =>
          event.eventType === 'ENROLLMENT_TOKEN_CREATED' &&
          event.targetId === enrollmentA.token.id,
      ),
    ).toBe(true);
    expect(
      eventsA.some(
        (event) =>
          event.eventType === 'ENDPOINT_ENROLLED' &&
          event.targetId === enrollmentA.endpointId,
      ),
    ).toBe(true);
    expect(
      eventsA.some((event) => event.targetId === enrollmentB.endpointId),
    ).toBe(false);

    const listedA = await request(harness!.app.getHttpServer())
      .get('/api/security-audit')
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id);
    expect(listedA.status).toBe(200);
    expect(
      listedA.body.some(
        (event: { targetId: string }) =>
          event.targetId === enrollmentA.endpointId,
      ),
    ).toBe(true);
    expect(
      listedA.body.some(
        (event: { targetId: string }) =>
          event.targetId === enrollmentB.endpointId,
      ),
    ).toBe(false);

    const tokenRecord = await harness!.prisma.enrollmentToken.findUniqueOrThrow(
      {
        where: { id: enrollmentA.token.id },
      },
    );
    const endpointRecord = await harness!.prisma.endpoint.findUniqueOrThrow({
      where: { id: enrollmentA.endpointId },
    });
    const auditPayload = JSON.stringify(listedA.body);
    for (const secret of [
      enrollmentA.token.rawToken,
      tokenRecord.tokenHash,
      enrollmentA.deviceSecret,
      endpointRecord.deviceSecretHash!,
    ]) {
      expect(auditPayload.includes(secret)).toBe(false);
    }
  });

  it('rolls back business and audit rows on real PostgreSQL uniqueness failures', async () => {
    const enrollment = await enrollForAudit(
      organizationA,
      adminTokenA,
      'rollback',
    );
    const auditId = randomUUID();
    const eventType = 'INTEGRATION_ROLLBACK_AUDIT';

    await expect(
      harness!.prisma.$transaction(async (tx) => {
        await tx.securityAuditEvent.create({
          data: {
            id: auditId,
            organizationId: organizationA.id,
            actorId: adminA.id,
            actorType: 'USER',
            eventType,
            targetType: 'INTEGRATION_TEST',
            targetId: enrollment.endpointId,
            outcome: 'SUCCESS',
          },
        });
        await tx.endpoint.create({
          data: {
            organizationId: organizationA.id,
            hostname: 'HOST-DUPLICATE-ROLLBACK',
            operatingSystem: 'WINDOWS',
            serialNumber: 'AUDIT-ROLLBACK',
          },
        });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    expect(
      await harness!.prisma.securityAuditEvent.count({
        where: { id: auditId },
      }),
    ).toBe(0);
    expect(
      await harness!.prisma.endpoint.count({
        where: {
          organizationId: organizationA.id,
          serialNumber: 'AUDIT-ROLLBACK',
        },
      }),
    ).toBe(1);

    const auditFailureId = randomUUID();
    await expect(
      harness!.prisma.$transaction(async (tx) => {
        const event = {
          id: auditFailureId,
          organizationId: organizationA.id,
          actorId: adminA.id,
          actorType: 'USER',
          eventType: 'INTEGRATION_AUDIT_FAILURE',
          targetType: 'INTEGRATION_TEST',
          targetId: enrollment.endpointId,
          outcome: 'SUCCESS' as const,
        };
        await tx.securityAuditEvent.create({ data: event });
        await tx.securityAuditEvent.create({ data: event });
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(
      await harness!.prisma.securityAuditEvent.count({
        where: { id: auditFailureId },
      }),
    ).toBe(0);
  });
});
