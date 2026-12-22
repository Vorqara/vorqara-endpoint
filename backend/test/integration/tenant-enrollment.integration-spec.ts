import { createHash, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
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

describe('PostgreSQL tenant and enrollment integration', () => {
  let harness: IntegrationHarness | undefined;
  let organizationA: FixtureOrganization;
  let organizationB: FixtureOrganization;
  let adminA: FixtureActor;
  let adminB: FixtureActor;
  let restrictedA: FixtureActor;
  let superAdmin: FixtureActor;
  let adminTokenA: string;
  let adminTokenB: string;
  let restrictedTokenA: string;
  let superAdminToken: string;

  beforeAll(async () => {
    harness = await createIntegrationHarness('tenant');
    await assertFixtureNamespaceAvailable(harness, {
      organizations: ['alpha', 'beta'],
      users: ['admin_alpha', 'admin_beta', 'restricted_alpha', 'superadmin'],
      members: ['admin_alpha', 'admin_beta', 'restricted_alpha'],
    });

    organizationA = await createOrganization(harness, 'alpha');
    organizationB = await createOrganization(harness, 'beta');

    const adminPermissions = [
      'devices:create',
      'devices:read',
      'devices:update',
      'devices:delete',
      'users:create',
      'security-audit:read',
    ];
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
      membershipRole: `${harness.idPrefix}_NO_PERMISSIONS`,
    });
    superAdmin = await createActor(harness, {
      name: 'superadmin',
      globalRole: 'SUPER_ADMIN',
      globalPermissions: ['devices:read'],
    });

    adminTokenA = await loginActor(harness, adminA);
    adminTokenB = await loginActor(harness, adminB);
    restrictedTokenA = await loginActor(harness, restrictedA);
    superAdminToken = await loginActor(harness, superAdmin);
  });

  afterAll(async () => {
    await closeIntegrationHarness(harness);
  });

  async function enroll(
    organizationId: string,
    actorToken: string,
    label: string,
    serialNumber: string,
    macAddress: string,
  ) {
    const token = await createEnrollmentToken(
      harness!,
      organizationId,
      actorToken,
      { name: `tenant-${label}`, maxUses: 8 },
    );
    const operationId = await createOperationId(harness!, 'enrollment');
    const response = await enrollEndpoint(harness!, token.rawToken, {
      operationId,
      hostname: `HOST-${label}`,
      serialNumber,
      macAddress,
    });
    return { token, operationId, response };
  }

  it('enforces explicit tenant context, membership permissions, and SUPER_ADMIN selection', async () => {
    const missingContext = await request(harness!.app.getHttpServer())
      .get('/api/endpoints')
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(missingContext.status).toBe(403);

    const conflictingContext = await request(harness!.app.getHttpServer())
      .get(`/api/endpoints?organizationId=${organizationB.id}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id);
    expect(conflictingContext.status).toBe(403);

    const insufficientMembershipPermission = await request(
      harness!.app.getHttpServer(),
    )
      .get('/api/endpoints')
      .set('Authorization', `Bearer ${restrictedTokenA}`)
      .set('x-organization-id', organizationA.id);
    expect(insufficientMembershipPermission.status).toBe(403);

    const superAdminWithoutContext = await request(harness!.app.getHttpServer())
      .get('/api/endpoints')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(superAdminWithoutContext.status).toBe(403);

    const superAdminWithContext = await request(harness!.app.getHttpServer())
      .get('/api/endpoints')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('x-organization-id', organizationA.id);
    expect(superAdminWithContext.status).toBe(200);
  });

  it('binds enrollment to the token organization and blocks cross-tenant reads and writes', async () => {
    const enrolled = await enroll(
      organizationB.id,
      adminTokenB,
      'cross-tenant',
      'BETA-100',
      'AA-BB-CC-DD-EE-21',
    );
    expect(enrolled.response.status).toBe(201);
    const endpointId = enrolled.response.body.endpointId as string;
    const endpoint = await harness!.prisma.endpoint.findUniqueOrThrow({
      where: { id: endpointId },
    });
    expect(endpoint.organizationId).toBe(organizationB.id);

    const crossTenantRead = await request(harness!.app.getHttpServer())
      .get(`/api/endpoints/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id);
    expect(crossTenantRead.status).toBe(404);

    const crossTenantWrite = await request(harness!.app.getHttpServer())
      .patch(`/api/endpoints/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id)
      .send({ serialNumber: 'CROSS-TENANT-CHANGE' });
    expect(crossTenantWrite.status).toBe(404);
    const unchanged = await harness!.prisma.endpoint.findUniqueOrThrow({
      where: { id: endpointId },
    });
    expect(unchanged.serialNumber).toBe('BETA-100');

    const token = await createEnrollmentToken(
      harness!,
      organizationA.id,
      adminTokenA,
      { name: 'forged-organization', maxUses: 1 },
    );
    const operationId = await createOperationId(harness!, 'enrollment');
    const forgedOrganization = await enrollEndpoint(harness!, token.rawToken, {
      operationId,
      hostname: 'HOST-FORGED',
      organizationId: organizationB.id,
    });
    expect(forgedOrganization.status).toBe(400);
    const persistedToken =
      await harness!.prisma.enrollmentToken.findUniqueOrThrow({
        where: { id: token.id },
      });
    expect(persistedToken.usedCount).toBe(0);
  });

  it('persists normalized identifiers, enforces organization-scoped uniqueness, and replays enrollment once', async () => {
    const rawTokenA = await createEnrollmentToken(
      harness!,
      organizationA.id,
      adminTokenA,
      { name: 'same-identifiers-alpha', maxUses: 8 },
    );
    const rawTokenB = await createEnrollmentToken(
      harness!,
      organizationB.id,
      adminTokenB,
      { name: 'same-identifiers-beta', maxUses: 8 },
    );

    const operationA = await createOperationId(harness!, 'enrollment');
    const first = await enrollEndpoint(harness!, rawTokenA.rawToken, {
      operationId: operationA,
      hostname: 'HOST-NORMALIZE-A',
      serialNumber: '  mixed-serial-01  ',
      macAddress: 'AA-BB-CC-DD-EE-31',
    });
    expect(first.status).toBe(201);

    const replay = await enrollEndpoint(harness!, rawTokenA.rawToken, {
      operationId: operationA,
      hostname: 'HOST-NORMALIZE-A',
      serialNumber: '  mixed-serial-01  ',
      macAddress: 'AA-BB-CC-DD-EE-31',
    });
    expect(replay.status).toBe(201);

    const endpointA = await harness!.prisma.endpoint.findUniqueOrThrow({
      where: { id: first.body.endpointId },
    });
    expect(endpointA.organizationId).toBe(organizationA.id);
    expect(endpointA.serialNumber).toBe('MIXED-SERIAL-01');
    expect(endpointA.macAddress).toBe('aa:bb:cc:dd:ee:31');
    expect(typeof first.body.deviceSecret).toBe('string');
    expect(
      await bcrypt.compare(
        first.body.deviceSecret,
        endpointA.deviceSecretHash!,
      ),
    ).toBe(true);
    expect(
      createHash('sha256').update(first.body.deviceSecret).digest('hex') ===
        createHash('sha256').update(replay.body.deviceSecret).digest('hex'),
    ).toBe(true);

    const storedEnrollmentToken =
      await harness!.prisma.enrollmentToken.findUniqueOrThrow({
        where: { id: rawTokenA.id },
      });
    expect(storedEnrollmentToken.tokenHash).toBe(
      createHash('sha256').update(rawTokenA.rawToken).digest('hex'),
    );
    expect(storedEnrollmentToken.usedCount).toBe(1);

    const operationB = await createOperationId(harness!, 'enrollment');
    const sameAcrossOrganizations = await enrollEndpoint(
      harness!,
      rawTokenB.rawToken,
      {
        operationId: operationB,
        hostname: 'HOST-NORMALIZE-B',
        serialNumber: 'MIXED-SERIAL-01',
        macAddress: 'aa:bb:cc:dd:ee:31',
      },
    );
    expect(sameAcrossOrganizations.status).toBe(201);
    const endpointB = await harness!.prisma.endpoint.findUniqueOrThrow({
      where: { id: sameAcrossOrganizations.body.endpointId },
    });
    expect(endpointB.organizationId).toBe(organizationB.id);

    const duplicateSerialOperation = await createOperationId(
      harness!,
      'enrollment',
    );
    const duplicateSerial = await enrollEndpoint(harness!, rawTokenA.rawToken, {
      operationId: duplicateSerialOperation,
      hostname: 'HOST-DUPLICATE-SERIAL',
      serialNumber: 'mixed-serial-01',
      macAddress: 'AA-BB-CC-DD-EE-32',
    });
    expect(duplicateSerial.status).toBe(409);

    const duplicateMacOperation = await createOperationId(
      harness!,
      'enrollment',
    );
    const duplicateMac = await enrollEndpoint(harness!, rawTokenA.rawToken, {
      operationId: duplicateMacOperation,
      hostname: 'HOST-DUPLICATE-MAC',
      serialNumber: 'UNIQUE-SERIAL-02',
      macAddress: 'aa:bb:cc:dd:ee:31',
    });
    expect(duplicateMac.status).toBe(409);

    const finalTokenA = await harness!.prisma.enrollmentToken.findUniqueOrThrow(
      { where: { id: rawTokenA.id } },
    );
    expect(finalTokenA.usedCount).toBe(1);
    const endpointCountA = await harness!.prisma.endpoint.count({
      where: { organizationId: organizationA.id },
    });
    expect(endpointCountA).toBe(1);
  });
});
