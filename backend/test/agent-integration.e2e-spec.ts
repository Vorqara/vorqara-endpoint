import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { EndpointStatus, CommandStatus, OperatingSystem } from '@prisma/client';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

// Patch BigInt serialization for tests as in main.ts
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

const applySelect = (
  record: Record<string, any>,
  select?: Record<string, boolean>,
) =>
  select
    ? Object.fromEntries(
        Object.entries(select)
          .filter(([, included]) => included)
          .map(([field]) => [field, record[field]]),
      )
    : record;

describe('Phase 1B: Windows Agent Integration & End-to-End API Lifecycle (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  // In-memory mock database state
  const mockEndpoints = new Map<string, any>();
  const mockHealthRecords = new Map<string, any>();
  const mockCommands = new Map<string, any>();
  const mockAuditEvents: any[] = [];
  const testEndpointId = 'ep-agent-integration';
  const testOrganizationId = 'org-agent-integration';
  const testDeviceSecret = 'vorq_devsec_integration_test_secret';

  const mockPrismaService: any = {
    $transaction: jest.fn().mockImplementation((callback) =>
      callback(mockPrismaService),
    ),
    endpoint: {
      create: jest.fn().mockImplementation(({ data }) => {
        const id = `ep-${Date.now()}`;
        const record = {
          id,
          ...data,
          status: data.status || EndpointStatus.ONLINE,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSeenAt: new Date(),
        };
        mockEndpoints.set(id, record);
        return Promise.resolve(record);
      }),
      findUnique: jest.fn().mockImplementation(({ where }) => {
        return Promise.resolve(mockEndpoints.get(where.id) || null);
      }),
      findFirst: jest.fn().mockImplementation(({ where, select }) => {
        if (!where) return Promise.resolve(null);
        if (where.id) {
          const record = mockEndpoints.get(where.id);
          if (!record) return Promise.resolve(null);
          if (where.organizationId && record.organizationId && record.organizationId !== where.organizationId) {
            return Promise.resolve(null);
          }
          if (where.credentialRevokedAt === null && record.credentialRevokedAt !== null) {
            return Promise.resolve(null);
          }
          if (where.status?.not && record.status === where.status.not) {
            return Promise.resolve(null);
          }
          return Promise.resolve(applySelect(record, select));
        }
        for (const record of mockEndpoints.values()) {
          if (where.organizationId && record.organizationId !== where.organizationId) continue;
          return Promise.resolve(applySelect(record, select));
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn().mockImplementation(({ where, select }) => {
        let list = Array.from(mockEndpoints.values());
        if (where?.organizationId) {
          list = list.filter((ep) => ep.organizationId === where.organizationId);
        }
        return Promise.resolve(list.map((endpoint) => applySelect(endpoint, select)));
      }),
      update: jest.fn().mockImplementation(({ where, data, select }) => {
        const existing = mockEndpoints.get(where.id);
        if (!existing) return Promise.resolve(null);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mockEndpoints.set(where.id, updated);
        return Promise.resolve(applySelect(updated, select));
      }),
      updateMany: jest.fn().mockImplementation(({ where, data }) => {
        const existing = mockEndpoints.get(where.id);
        if (!existing) return Promise.resolve({ count: 0 });
        if (
          where.organizationId &&
          existing.organizationId !== where.organizationId
        ) return Promise.resolve({ count: 0 });
        if (
          where.credentialRevokedAt === null &&
          existing.credentialRevokedAt !== null
        ) return Promise.resolve({ count: 0 });
        if (where.status?.not && existing.status === where.status.not) {
          return Promise.resolve({ count: 0 });
        }
        mockEndpoints.set(where.id, { ...existing, ...data, updatedAt: new Date() });
        return Promise.resolve({ count: 1 });
      }),
    },
    endpointHealth: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        return Promise.resolve(mockHealthRecords.get(where.endpointId) || null);
      }),
      upsert: jest.fn().mockImplementation(({ where, create, update }) => {
        const existing = mockHealthRecords.get(where.endpointId);
        const record = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `health-${Date.now()}`, ...create, createdAt: new Date(), updatedAt: new Date() };
        mockHealthRecords.set(where.endpointId, record);
        return Promise.resolve(record);
      }),
    },
    endpointCommand: {
      create: jest.fn().mockImplementation(({ data }) => {
        const id = `cmd-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const record = {
          id,
          ...data,
          status: CommandStatus.PENDING,
          createdAt: new Date(),
        };
        mockCommands.set(id, record);
        return Promise.resolve(record);
      }),
      findMany: jest.fn().mockImplementation(({ where }) => {
        const results = Array.from(mockCommands.values()).filter((cmd) => {
          if (where.endpointId && cmd.endpointId !== where.endpointId) return false;
          if (where.status && cmd.status !== where.status) return false;
          return true;
        });
        return Promise.resolve(results);
      }),
      findFirst: jest.fn().mockImplementation(({ where, include }) => {
        const command = mockCommands.get(where.id);
        if (!command) return Promise.resolve(null);
        const endpoint = mockEndpoints.get(command.endpointId);
        if (
          where.endpoint?.organizationId &&
          endpoint?.organizationId !== where.endpoint.organizationId
        ) {
          return Promise.resolve(null);
        }
        return Promise.resolve({
          ...command,
          endpoint: applySelect(endpoint, include?.endpoint?.select),
        });
      }),
      findUnique: jest.fn().mockImplementation(({ where }) => {
        const command = mockCommands.get(where.id);
        if (!command) return Promise.resolve(null);
        return Promise.resolve({
          ...command,
          endpoint: mockEndpoints.get(command.endpointId),
        });
      }),
      update: jest.fn().mockImplementation(({ where, data }) => {
        const existing = mockCommands.get(where.id);
        if (!existing) return Promise.resolve(null);
        const updated = { ...existing, ...data };
        mockCommands.set(where.id, updated);
        return Promise.resolve(updated);
      }),
      updateMany: jest.fn().mockImplementation(({ where, data }) => {
        const existing = mockCommands.get(where.id);
        if (!existing) return Promise.resolve({ count: 0 });
        if (where.endpointId && existing.endpointId !== where.endpointId) {
          return Promise.resolve({ count: 0 });
        }
        if (where.status && existing.status !== where.status) {
          return Promise.resolve({ count: 0 });
        }
        mockCommands.set(where.id, { ...existing, ...data });
        return Promise.resolve({ count: 1 });
      }),
    },
    user: {
      findUnique: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve({
          id: where.id,
          email: 'admin@example.test',
          role: 'SUPER_ADMIN',
          isActive: true,
          deletedAt: null,
        }),
      ),
    },
    permission: {
      findMany: jest.fn().mockResolvedValue(
        [
          'devices:read',
          'devices:update',
          'endpoint:scan',
          'endpoint:isolate',
          'endpoint:restore',
          'security-audit:read',
        ].map((name) => ({ name })),
      ),
    },
    organization: {
      findFirst: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve(
          where.id === testOrganizationId
            ? {
                id: testOrganizationId,
                status: 'ACTIVE',
                deletedAt: null,
              }
            : null,
        ),
      ),
    },
    securityAuditEvent: {
      create: jest.fn().mockImplementation(({ data }) => {
        const event = {
          id: `audit-${Date.now()}-${mockAuditEvents.length}`,
          ...data,
          createdAt: new Date(),
        };
        mockAuditEvents.push(event);
        return Promise.resolve(event);
      }),
      findMany: jest.fn().mockImplementation(({ where, take }) => {
        return Promise.resolve(
          mockAuditEvents
            .filter(
              (event) =>
                !where ||
                !Object.prototype.hasOwnProperty.call(where, 'organizationId') ||
                event.organizationId === where.organizationId,
            )
            .slice(0, take),
        );
      }),
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    jwtService = moduleFixture.get<JwtService>(JwtService);

    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  // State shared across integration sequence
  let agentToken: string;
  let endpointId = testEndpointId;
  let commandId: string;
  let dashboardUserToken: string;

  beforeAll(async () => {
    const deviceSecretHash = await bcrypt.hash(testDeviceSecret, 12);
    mockEndpoints.set(testEndpointId, {
      id: testEndpointId,
      organizationId: testOrganizationId,
      hostname: 'WIN-TEST-01',
      operatingSystem: OperatingSystem.WINDOWS,
      agentVersion: '0.1.0',
      status: EndpointStatus.ONLINE,
      connectivityStatus: 'ONLINE',
      deviceSecretHash,
      credentialRevokedAt: null,
      credentialIssuedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Generate an authorized dashboard user token with required permissions
    dashboardUserToken = await jwtService.signAsync({
      sub: 'dashboard-admin-1',
      email: 'admin@vorqara.com',
      role: 'SUPER_ADMIN',
      permissions: ['devices:read', 'devices:update', 'endpoint:scan', 'endpoint:isolate'],
      organizationId: testOrganizationId,
    });
  });

  // -------------------------------------------------------------
  // Step 1: Agent Authentication
  // -------------------------------------------------------------
  describe('1. Agent Authentication (/api/agent-auth/login)', () => {
    it('should reject agent authentication if required fields are missing', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({})
        .expect(400);

      expect(response.body.message.join(' ')).toContain('endpointId');
    });

    it('should reject legacy registration-key authentication', async () => {
      await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          registrationKey: 'vorqara-agent-dev',
          hostname: 'WIN-TEST-01',
          operatingSystem: 'WINDOWS',
          agentVersion: '0.1.0',
        })
        .expect(400);
    });

    it('should authenticate with endpoint identity and return a bound Bearer token', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          endpointId: testEndpointId,
          deviceSecret: testDeviceSecret,
          agentVersion: '0.1.0',
        })
        .expect(201);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('tokenType', 'Bearer');
      agentToken = response.body.accessToken;

      // Verify token type claim is 'agent'
      const decoded: any = jwtService.decode(agentToken);
      expect(decoded.type).toBe('agent');
      expect(decoded.sub).toBe(testEndpointId);
      expect(decoded.organizationId).toBe(testOrganizationId);
      expect(decoded.hostname).toBe('WIN-TEST-01');
    });
  });

  // -------------------------------------------------------------
  // Step 2: Reject Legacy Endpoint Registration
  // -------------------------------------------------------------
  describe('2. Legacy Endpoint Registration (/api/endpoints)', () => {
    it('should not expose the legacy endpoint registration route', async () => {
      await request(app.getHttpServer())
        .post('/api/endpoints')
        .send({
          hostname: 'WIN-TEST-01',
          operatingSystem: 'WINDOWS',
        })
        .expect(404);
    });
  });

  // -------------------------------------------------------------
  // Step 3: Asynchronous Heartbeat
  // -------------------------------------------------------------
  describe('3. Endpoint Heartbeat (/api/endpoints/:id/heartbeat)', () => {
    it('should reject non-whitelisted fields in heartbeat (e.g. status: ONLINE)', async () => {
      await request(app.getHttpServer())
        .post(`/api/endpoints/${endpointId}/heartbeat`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          status: 'ONLINE', // Non-whitelisted field
        })
        .expect(400);
    });

    it('should accept valid heartbeat payload and update status to ONLINE', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/endpoints/${endpointId}/heartbeat`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          ipAddress: '192.168.1.100',
          username: 'Stephen',
          agentVersion: '0.1.0',
        })
        .expect(201);

      expect(response.body.status).toBe(EndpointStatus.ONLINE);
      expect(response.body.connectivityStatus).toBe('ONLINE');
      expect(mockEndpoints.get(endpointId).status).toBe(EndpointStatus.ONLINE);
      expect(mockEndpoints.get(endpointId).connectivityStatus).toBe('ONLINE');
    });
  });

  describe('3a. Endpoint lifecycle protection', () => {
    it('rejects lifecycle status through the general update route', async () => {
      await request(app.getHttpServer())
        .patch(`/api/endpoints/${endpointId}`)
        .set('Authorization', `Bearer ${dashboardUserToken}`)
        .set('x-organization-id', testOrganizationId)
        .send({ status: EndpointStatus.RETIRED })
        .expect(400);

      expect(mockEndpoints.get(endpointId).status).toBe(EndpointStatus.ONLINE);
    });

    it('reports network isolation as unsupported without changing endpoint status', async () => {
      await request(app.getHttpServer())
        .patch(`/api/endpoints/${endpointId}/isolate`)
        .set('Authorization', `Bearer ${dashboardUserToken}`)
        .set('x-organization-id', testOrganizationId)
        .expect(501);

      expect(mockEndpoints.get(endpointId).status).toBe(EndpointStatus.ONLINE);
      expect(mockAuditEvents[mockAuditEvents.length - 1]).toEqual(
        expect.objectContaining({
          eventType: 'ENDPOINT_ISOLATE_UNSUPPORTED',
          outcome: 'FAILURE',
        }),
      );
    });
  });

  // -------------------------------------------------------------
  // Step 4: Health & Telemetry Ingestion
  // -------------------------------------------------------------
  describe('4. Health Telemetry Ingestion (/api/endpoint-health/:endpointId)', () => {
    it('should reject telemetry without Agent Bearer token', async () => {
      await request(app.getHttpServer())
        .post(`/api/endpoint-health/${endpointId}`)
        .send({
          cpuUsage: 15.2,
        })
        .expect(401);
    });

    it('should ingest valid SystemHealth payload matching SubmitHealthDto', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/endpoint-health/${endpointId}`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          cpuUsage: 24.5,
          memoryUsage: 55.0,
          diskUsage: 68.2,
          uptimeSeconds: 86400,
          defenderEnabled: true,
          firewallEnabled: true,
          bitLockerEnabled: true,
          secureBootEnabled: true,
          tpmEnabled: true,
          agentRunning: true,
          networkConnected: true,
          pendingRestart: false,
        })
        .expect(201);

      expect(response.body).toHaveProperty('endpointId', endpointId);
      expect(response.body).toHaveProperty('healthScore', 100);
      expect(mockHealthRecords.get(endpointId)).toBeDefined();
    });
  });

  // -------------------------------------------------------------
  // Step 5: Dashboard Command Dispatch & Allowlist Enforcement
  // -------------------------------------------------------------
  describe('5. Dashboard Command Dispatch & Whitelisting (/api/endpoint-commands/:endpointId)', () => {
    it('should reject non-whitelisted arbitrary commands (anti-RCE)', async () => {
      await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${endpointId}`)
        .set('Authorization', `Bearer ${dashboardUserToken}`)
        .set('x-organization-id', testOrganizationId)
        .send({
          command: 'rmdir /s /q C:\\Windows',
        })
        .expect(400);
    });

    it('should dispatch whitelisted command and assign PENDING status', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${endpointId}`)
        .set('Authorization', `Bearer ${dashboardUserToken}`)
        .set('x-organization-id', testOrganizationId)
        .send({
          command: 'GET_SYSTEM_INFO',
          payload: {},
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.command).toBe('GET_SYSTEM_INFO');
      expect(response.body.status).toBe(CommandStatus.PENDING);
      commandId = response.body.id;
    });
  });

  // -------------------------------------------------------------
  // Step 6: Agent Command Polling (HTTP GET)
  // -------------------------------------------------------------
  describe('6. Agent Command Polling (/api/endpoint-commands/:endpointId/pending)', () => {
    it('should reject agent command polling via POST method (must use GET)', async () => {
      await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${endpointId}/pending`)
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(404);
    });

    it('should return pending commands when polled via GET with Agent Bearer token', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/endpoint-commands/${endpointId}/pending`)
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
      expect(response.body[0].id).toBe(commandId);
      expect(response.body[0].command).toBe('GET_SYSTEM_INFO');
    });

    it('should reject polling for a non-matching endpoint identity', async () => {
      await request(app.getHttpServer())
        .get('/api/endpoint-commands/non-existent-endpoint/pending')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(403);
    });
  });

  // -------------------------------------------------------------
  // Step 7: Command Execution Lifecycle & Result Reporting
  // -------------------------------------------------------------
  describe('7. Command Lifecycle & Result Reporting', () => {
    it('agent should transition command status to RUNNING', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/api/endpoint-commands/${commandId}/running`)
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(200);

      expect(response.body.status).toBe(CommandStatus.RUNNING);
    });

    it('agent should submit successful command result matching CommandResultDto', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${commandId}/result`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          success: true,
          output: {
            hostname: 'WIN-TEST-01',
            operatingSystem: 'WINDOWS',
            serialNumber: 'ABC123456789',
          },
          exitCode: 0,
        })
        .expect(201);

      expect(response.body.status).toBe(CommandStatus.COMPLETED);
      expect(response.body.output.hostname).toBe('WIN-TEST-01');
      expect(response.body.exitCode).toBe(0);
    });

    it('dashboard should see COMPLETED command details', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/endpoint-commands/command/${commandId}`)
        .set('Authorization', `Bearer ${dashboardUserToken}`)
        .set('x-organization-id', testOrganizationId)
        .expect(200);

      expect(response.body.status).toBe(CommandStatus.COMPLETED);
      expect(response.body.output).toBeDefined();
    });
  });

  // -------------------------------------------------------------
  // Step 8: Security Boundary & Privilege Separation Verification
  // -------------------------------------------------------------
  describe('8. Privilege Separation & Security Boundaries', () => {
    it('agent routes reject a signed legacy JWT without endpoint identity claims', async () => {
      const unboundAgentToken = await jwtService.signAsync({
        type: 'agent',
        hostname: 'LEGACY-WIN-01',
      });

      await request(app.getHttpServer())
        .get(`/api/endpoint-commands/${endpointId}/pending`)
        .set('Authorization', `Bearer ${unboundAgentToken}`)
        .expect(401);
    });

    it('agent routes reject an endpoint ID that does not match the JWT identity', async () => {
      await request(app.getHttpServer())
        .post('/api/endpoints/ep-other/heartbeat')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({})
        .expect(403);
    });

    it('agent token should NOT be able to access dashboard user endpoints', async () => {
      await request(app.getHttpServer())
        .get('/api/users')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(401);
    });

    it('agent token should NOT be able to queue commands on other endpoints', async () => {
      await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${endpointId}`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ command: 'GET_SYSTEM_INFO' })
        .expect(401);
    });
  });
});
