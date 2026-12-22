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
  expectHttpStatus,
  FixtureActor,
  FixtureOrganization,
  IntegrationHarness,
  loginActor,
} from './fixtures';

describe('PostgreSQL command and telemetry integration', () => {
  let harness: IntegrationHarness | undefined;
  let organizationA: FixtureOrganization;
  let organizationB: FixtureOrganization;
  let adminA: FixtureActor;
  let adminB: FixtureActor;
  let adminTokenA: string;
  let adminTokenB: string;

  beforeAll(async () => {
    harness = await createIntegrationHarness('command-telemetry');
    await assertFixtureNamespaceAvailable(harness, {
      organizations: ['alpha', 'beta'],
      users: ['admin_alpha', 'admin_beta'],
      members: ['admin_alpha', 'admin_beta'],
    });
    organizationA = await createOrganization(harness, 'alpha');
    organizationB = await createOrganization(harness, 'beta');
    adminA = await createActor(harness, {
      name: 'admin_alpha',
      globalRole: 'ORG_ADMIN',
      organization: organizationA,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: ['devices:create', 'devices:read', 'devices:update'],
    });
    adminB = await createActor(harness, {
      name: 'admin_beta',
      globalRole: 'ORG_ADMIN',
      organization: organizationB,
      membershipRole: 'ORG_ADMIN',
      membershipPermissions: ['devices:create', 'devices:read', 'devices:update'],
    });
    adminTokenA = await loginActor(harness, adminA);
    adminTokenB = await loginActor(harness, adminB);
  });

  afterAll(async () => {
    await closeIntegrationHarness(harness);
  });

  async function enroll(organization: FixtureOrganization, token: string) {
    const operationId = await createOperationId(harness!, 'enrollment');
    const uniqueSuffix = operationId.replace(/-/g, '').slice(0, 8);
    return enrollEndpoint(harness!, token, {
      operationId,
      hostname: `HOST-${organization.slug}-${uniqueSuffix}`,
      serialNumber: `SERIAL-${organization.slug}-${uniqueSuffix}`,
    });
  }

  it('persists heartbeat and telemetry and rejects cross-tenant command access', async () => {
    const tokenA = await createEnrollmentToken(
      harness!,
      organizationA.id,
      adminTokenA,
      { name: 'command-alpha', maxUses: 1 },
    );
    const enrolled = await enroll(organizationA, tokenA.rawToken);
    expectHttpStatus(enrolled, 201, 'Agent endpoint enrollment');
    const endpointId = enrolled.body.endpointId as string;
    const deviceSecret = enrolled.body.deviceSecret as string;

    const login = await request(harness!.app.getHttpServer())
      .post('/api/agent-auth/login')
      .send({ endpointId, deviceSecret });
    expectHttpStatus(login, 201, 'Agent login');
    const agentToken = login.body.accessToken as string;

    const heartbeat = await request(harness!.app.getHttpServer())
      .post(`/api/endpoints/${endpointId}/heartbeat`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        ipAddress: '127.0.0.1',
        agentVersion: '1.0.0',
        username: 'integration-user',
      });
    expectHttpStatus(heartbeat, 201, 'Endpoint heartbeat');

    const persisted = await harness!.prisma.endpoint.findUniqueOrThrow({
      where: { id: endpointId },
    });
    expect(persisted.organizationId).toBe(organizationA.id);
    expect(persisted.lastSeenAt).toBeTruthy();
    expect(persisted.connectivityStatus).toBe('ONLINE');

    const telemetry = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-health/${endpointId}`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        cpuUsage: 25,
        memoryUsage: 40,
        diskUsage: 55,
        uptimeSeconds: 3600,
        defenderEnabled: null,
        firewallEnabled: true,
        bitLockerEnabled: true,
        secureBootEnabled: true,
        tpmEnabled: true,
        agentRunning: true,
        networkConnected: true,
        pendingRestart: false,
      });
    expectHttpStatus(telemetry, 201, 'Endpoint telemetry');

    const health = await harness!.prisma.endpointHealth.findUniqueOrThrow({
      where: { endpointId },
    });
    expect(health.cpuUsage).toBe(25);
    expect(health.defenderEnabled).toBeNull();

    const operationId = randomUUID();
    const queued = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-commands/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id)
      .send({
        command: 'process.terminate',
        payload: { pid: 1234 },
        operationId,
      });
    expectHttpStatus(queued, 201, 'Process termination command');

    const replay = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-commands/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id)
      .send({
        command: 'process.terminate',
        payload: { pid: 1234 },
        operationId,
      });
    expectHttpStatus(replay, 201, 'Replay-safe command submission');
    expect(replay.body.id).toBe(queued.body.id);

    const crossTenant = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-commands/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenB}`)
      .set('x-organization-id', organizationB.id)
      .send({
        command: 'GET_SYSTEM_INFO',
        operationId: randomUUID(),
      });
    expectHttpStatus(crossTenant, 404, 'Cross-tenant command rejection');

    const pending = await request(harness!.app.getHttpServer())
      .get(`/api/endpoint-commands/${endpointId}/pending`)
      .set('Authorization', `Bearer ${agentToken}`);
    expectHttpStatus(pending, 200, 'Agent pending commands');
    const pendingCommand = pending.body.find(
      (command: { id: string }) => command.id === queued.body.id,
    );
    expect(pendingCommand).toBeTruthy();

    const running = await request(harness!.app.getHttpServer())
      .patch(`/api/endpoint-commands/${queued.body.id}/running`)
      .set('Authorization', `Bearer ${agentToken}`);
    expectHttpStatus(running, 200, 'Agent command running transition');

    const result = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-commands/${queued.body.id}/result`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        success: true,
        output: { pid: 1234, terminated: true },
        exitCode: 0,
      });
    expectHttpStatus(result, 201, 'Agent command result');
    expect(result.body.status).toBe('COMPLETED');

    const storedCommand =
      await harness!.prisma.endpointCommand.findUniqueOrThrow({
        where: { id: queued.body.id },
      });
    expect(storedCommand.status).toBe('COMPLETED');
    expect(storedCommand.executedAt).toBeTruthy();
  });

  it('rejects arbitrary PowerShell operations and invalid process parameters', async () => {
    const token = await createEnrollmentToken(
      harness!,
      organizationA.id,
      adminTokenA,
      { name: 'command-validation', maxUses: 1 },
    );
    const enrolled = await enroll(organizationA, token.rawToken);
    expectHttpStatus(enrolled, 201, 'Validation endpoint enrollment');
    const endpointId = enrolled.body.endpointId as string;

    const invalidShell = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-commands/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id)
      .send({
        command: 'powershell.run',
        payload: {
          operation: 'REMOVE_FILE',
          script: 'Remove-Item C:\\temp\\data',
        },
        operationId: randomUUID(),
      });
    expectHttpStatus(invalidShell, 400, 'Arbitrary PowerShell rejection');

    const invalidPid = await request(harness!.app.getHttpServer())
      .post(`/api/endpoint-commands/${endpointId}`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .set('x-organization-id', organizationA.id)
      .send({
        command: 'process.terminate',
        payload: { pid: 0 },
        operationId: randomUUID(),
      });
    expectHttpStatus(invalidPid, 400, 'Invalid PID rejection');
  });
});
