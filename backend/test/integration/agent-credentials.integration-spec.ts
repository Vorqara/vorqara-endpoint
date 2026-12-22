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
  expectHttpStatus,
  FixtureActor,
  FixtureOrganization,
  IntegrationHarness,
  loginActor,
} from './fixtures';

describe('PostgreSQL agent credential integration', () => {
  let harness: IntegrationHarness | undefined;
  let organization: FixtureOrganization;
  let admin: FixtureActor;
  let adminToken: string;

  beforeAll(async () => {
    harness = await createIntegrationHarness('agent-credentials');
    await assertFixtureNamespaceAvailable(harness, {
      organizations: ['agent'],
      users: ['admin'],
      members: ['admin'],
    });
    organization = await createOrganization(harness, 'agent');
    admin = await createActor(harness, {
      name: 'admin',
      globalRole: 'ORG_ADMIN',
      organization,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: ['devices:create', 'devices:read'],
    });
    adminToken = await loginActor(harness, admin);
  });

  afterAll(async () => {
    await closeIntegrationHarness(harness);
  });

  async function provisionEndpoint(label: string) {
    const token = await createEnrollmentToken(
      harness!,
      organization.id,
      adminToken,
      { name: `agent-${label}`, maxUses: 1 },
    );
    const operationId = await createOperationId(harness!, 'enrollment');
    const enrollment = await enrollEndpoint(harness!, token.rawToken, {
      operationId,
      hostname: `HOST-AGENT-${label}`,
      serialNumber: `AGENT-${label.toUpperCase()}`,
    });
    expectHttpStatus(enrollment, 201, `Endpoint enrollment (${label})`);
    return {
      endpointId: enrollment.body.endpointId as string,
      deviceSecret: enrollment.body.deviceSecret as string,
    };
  }

  async function loginAgent(endpointId: string, deviceSecret: string) {
    const response = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/login')
      .send({ endpointId, deviceSecret });
    return response;
  }

  async function rotate(
    accessToken: string,
    currentDeviceSecret: string,
    operationId: string,
  ) {
    return request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ operationId, currentDeviceSecret });
  }

  async function auditEvents(endpointId: string) {
    return harness!.prisma.securityAuditEvent.findMany({
      where: { organizationId: organization.id, targetId: endpointId },
      orderBy: { createdAt: 'asc' },
    });
  }

  it('persists hashed credentials, supports proof-bound recovery, and completes rotation', async () => {
    const endpoint = await provisionEndpoint('lifecycle');
    const initialHash = (
      await harness!.prisma.endpoint.findUniqueOrThrow({
        where: { id: endpoint.endpointId },
      })
    ).deviceSecretHash!;
    expect(await bcrypt.compare(endpoint.deviceSecret, initialHash)).toBe(true);

    const initialLogin = await loginAgent(
      endpoint.endpointId,
      endpoint.deviceSecret,
    );
    expectHttpStatus(initialLogin, 201, 'Initial agent login');
    const operationId = await createOperationId(harness!, 'credential');
    const initiated = await rotate(
      initialLogin.body.accessToken,
      endpoint.deviceSecret,
      operationId,
    );
    expectHttpStatus(initiated, 201, 'Credential rotation');
    const replacementSecret = initiated.body.deviceSecret as string;

    const staleReplay = await rotate(
      initialLogin.body.accessToken,
      endpoint.deviceSecret,
      operationId,
    );
    expectHttpStatus(staleReplay, 401, 'Replay with superseded agent token');

    const replacementLogin = await loginAgent(
      endpoint.endpointId,
      replacementSecret,
    );
    expectHttpStatus(replacementLogin, 201, 'Login with rotated credential');
    const replay = await rotate(
      replacementLogin.body.accessToken,
      endpoint.deviceSecret,
      operationId,
    );
    expectHttpStatus(replay, 201, 'Credential replay with current agent token');
    expect(replay.body.deviceSecret).toBe(replacementSecret);

    const recovery = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/recover')
      .send({
        endpointId: endpoint.endpointId,
        operationId,
        currentDeviceSecret: endpoint.deviceSecret,
      });
    expectHttpStatus(recovery, 201, 'Credential recovery');
    expect(recovery.body.deviceSecret).toBe(replacementSecret);

    const wrongProof = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/recover')
      .send({
        endpointId: endpoint.endpointId,
        operationId,
        currentDeviceSecret: 'wrong-integration-proof',
      });
    expectHttpStatus(wrongProof, 401, 'Credential recovery with invalid proof');

    const endpointAfterRotation =
      await harness!.prisma.endpoint.findUniqueOrThrow({
        where: { id: endpoint.endpointId },
      });
    expect(endpointAfterRotation.deviceSecretHash).not.toBe(initialHash);
    expect(
      await bcrypt.compare(
        replacementSecret,
        endpointAfterRotation.deviceSecretHash!,
      ),
    ).toBe(true);

    const currentLogin = await loginAgent(
      endpoint.endpointId,
      replacementSecret,
    );
    expect(currentLogin.status).toBe(201);
    const completed = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/complete')
      .set('Authorization', `Bearer ${currentLogin.body.accessToken}`)
      .send({ operationId });
    expect(completed.status).toBe(201);

    const recoveryRecord =
      await harness!.prisma.agentCredentialRecovery.findUniqueOrThrow({
        where: { operationId },
      });
    expect(recoveryRecord.completedAt).toBeTruthy();
    expect(recoveryRecord.previousSecretHash).toBeNull();
    expect(recoveryRecord.replacementCiphertext).toBeNull();

    const afterCompletionRecovery = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/recover')
      .send({
        endpointId: endpoint.endpointId,
        operationId,
        currentDeviceSecret: endpoint.deviceSecret,
      });
    expect(afterCompletionRecovery.status).toBe(401);

    const events = await auditEvents(endpoint.endpointId);
    const eventTypes = events.map(({ eventType }) => eventType);
    expect(eventTypes).toContain('DEVICE_SECRET_ROTATION_INITIATED');
    expect(eventTypes).toContain('DEVICE_SECRET_ROTATION_RECOVERED');
    expect(eventTypes).toContain('DEVICE_SECRET_ROTATION_RECOVERY_FAILED');
    expect(eventTypes).toContain('DEVICE_SECRET_ROTATION_COMPLETED');
    const serializedEvents = JSON.stringify(events);
    for (const secret of [
      endpoint.deviceSecret,
      replacementSecret,
      initialHash,
      endpointAfterRotation.deviceSecretHash!,
    ]) {
      expect(serializedEvents.includes(secret)).toBe(false);
    }
  });

  it('rejects recovery and replay of a superseded rotation while keeping the latest credential valid', async () => {
    const endpoint = await provisionEndpoint('superseded');
    const initialLogin = await loginAgent(
      endpoint.endpointId,
      endpoint.deviceSecret,
    );
    expect(initialLogin.status).toBe(201);

    const operationA = await createOperationId(harness!, 'credential');
    const rotationA = await rotate(
      initialLogin.body.accessToken,
      endpoint.deviceSecret,
      operationA,
    );
    expect(rotationA.status).toBe(201);
    const secretA = rotationA.body.deviceSecret as string;

    const loginA = await loginAgent(endpoint.endpointId, secretA);
    expect(loginA.status).toBe(201);
    const operationB = await createOperationId(harness!, 'credential');
    const rotationB = await rotate(
      loginA.body.accessToken,
      secretA,
      operationB,
    );
    expect(rotationB.status).toBe(201);
    const secretB = rotationB.body.deviceSecret as string;

    const loginB = await loginAgent(endpoint.endpointId, secretB);
    expect(loginB.status).toBe(201);
    const completedB = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/complete')
      .set('Authorization', `Bearer ${loginB.body.accessToken}`)
      .send({ operationId: operationB });
    expect(completedB.status).toBe(201);

    const staleRecovery = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/recover')
      .send({
        endpointId: endpoint.endpointId,
        operationId: operationA,
        currentDeviceSecret: endpoint.deviceSecret,
      });
    expect(staleRecovery.status).toBe(401);

    const staleReplay = await rotate(
      loginB.body.accessToken,
      endpoint.deviceSecret,
      operationA,
    );
    expect(staleReplay.status).toBe(401);

    const endpointAfterAttempts =
      await harness!.prisma.endpoint.findUniqueOrThrow({
        where: { id: endpoint.endpointId },
      });
    expect(endpointAfterAttempts.credentialIssuedAt).toEqual(
      (
        await harness!.prisma.agentCredentialRecovery.findUniqueOrThrow({
          where: { operationId: operationB },
        })
      ).rotatedIssuedAt,
    );
    expect(
      await bcrypt.compare(secretB, endpointAfterAttempts.deviceSecretHash!),
    ).toBe(true);
    expect((await loginAgent(endpoint.endpointId, secretB)).status).toBe(201);
    expect((await loginAgent(endpoint.endpointId, secretA)).status).toBe(401);
    expect(
      (await loginAgent(endpoint.endpointId, endpoint.deviceSecret)).status,
    ).toBe(401);

    const [recoveryA, recoveryB] = await Promise.all([
      harness!.prisma.agentCredentialRecovery.findUniqueOrThrow({
        where: { operationId: operationA },
      }),
      harness!.prisma.agentCredentialRecovery.findUniqueOrThrow({
        where: { operationId: operationB },
      }),
    ]);
    expect(recoveryA.completedAt).toBeNull();
    expect(recoveryA.replacementCiphertext).toBeTruthy();
    expect(recoveryB.completedAt).toBeTruthy();
    expect(recoveryB.previousSecretHash).toBeNull();
    expect(recoveryB.replacementCiphertext).toBeNull();

    const events = await auditEvents(endpoint.endpointId);
    const failedRecoveryEvents = events.filter(
      ({ eventType, outcome }) =>
        eventType === 'DEVICE_SECRET_ROTATION_RECOVERY_FAILED' &&
        outcome === 'FAILURE',
    );
    expect(failedRecoveryEvents).toHaveLength(2);
    expect(
      events.some(
        ({ eventType }) => eventType === 'DEVICE_SECRET_ROTATION_RECOVERED',
      ),
    ).toBe(false);
  });

  it('rolls back an expired pending rotation only while its credential version remains current', async () => {
    const endpoint = await provisionEndpoint('expiry');
    const initialLogin = await loginAgent(
      endpoint.endpointId,
      endpoint.deviceSecret,
    );
    expect(initialLogin.status).toBe(201);
    const operationId = await createOperationId(harness!, 'credential');
    const rotation = await rotate(
      initialLogin.body.accessToken,
      endpoint.deviceSecret,
      operationId,
    );
    expect(rotation.status).toBe(201);

    await harness!.prisma.agentCredentialRecovery.update({
      where: { operationId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const currentLogin = await loginAgent(
      endpoint.endpointId,
      rotation.body.deviceSecret,
    );
    expect(currentLogin.status).toBe(201);
    const expiredCompletion = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/rotate-secret/complete')
      .set('Authorization', `Bearer ${currentLogin.body.accessToken}`)
      .send({ operationId });
    expect(expiredCompletion.status).toBe(409);

    expect(
      (await loginAgent(endpoint.endpointId, endpoint.deviceSecret)).status,
    ).toBe(201);
    expect(
      (await loginAgent(endpoint.endpointId, rotation.body.deviceSecret))
        .status,
    ).toBe(401);
    const recovery =
      await harness!.prisma.agentCredentialRecovery.findUniqueOrThrow({
        where: { operationId },
      });
    expect(recovery.previousSecretHash).toBeNull();
    expect(recovery.replacementCiphertext).toBeNull();
    const events = await auditEvents(endpoint.endpointId);
    expect(events.map(({ eventType }) => eventType)).toContain(
      'DEVICE_SECRET_ROTATION_EXPIRED_ROLLED_BACK',
    );
  });
});
