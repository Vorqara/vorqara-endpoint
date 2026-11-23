// Ensure test environment variables are set before any NestJS modules evaluate
process.env.JWT_SECRET = 'test-jwt-secret-for-agent-e2e-testing-32chars';
process.env.AGENT_REGISTRATION_KEY = 'vorqara-agent-dev';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { EndpointStatus, CommandStatus, OperatingSystem } from '@prisma/client';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

// Patch BigInt serialization for tests as in main.ts
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

describe('Phase 1B: Windows Agent Integration & End-to-End API Lifecycle (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  // In-memory mock database state
  const mockEndpoints = new Map<string, any>();
  const mockHealthRecords = new Map<string, any>();
  const mockCommands = new Map<string, any>();

  const mockPrismaService = {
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
      findFirst: jest.fn().mockImplementation(({ where }) => {
        if (!where) return Promise.resolve(null);
        if (where.id) {
          const record = mockEndpoints.get(where.id);
          if (!record) return Promise.resolve(null);
          if (where.organizationId && record.organizationId && record.organizationId !== where.organizationId) {
            return Promise.resolve(null);
          }
          return Promise.resolve(record);
        }
        for (const record of mockEndpoints.values()) {
          if (where.organizationId && record.organizationId !== where.organizationId) continue;
          return Promise.resolve(record);
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn().mockImplementation(({ where }) => {
        let list = Array.from(mockEndpoints.values());
        if (where?.organizationId) {
          list = list.filter((ep) => ep.organizationId === where.organizationId);
        }
        return Promise.resolve(list);
      }),
      update: jest.fn().mockImplementation(({ where, data }) => {
        const existing = mockEndpoints.get(where.id);
        if (!existing) return Promise.resolve(null);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mockEndpoints.set(where.id, updated);
        return Promise.resolve(updated);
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
      findUnique: jest.fn().mockImplementation(({ where }) => {
        return Promise.resolve(mockCommands.get(where.id) || null);
      }),
      update: jest.fn().mockImplementation(({ where, data }) => {
        const existing = mockCommands.get(where.id);
        if (!existing) return Promise.resolve(null);
        const updated = { ...existing, ...data };
        mockCommands.set(where.id, updated);
        return Promise.resolve(updated);
      }),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ id: 'user-admin', role: 'SUPER_ADMIN' }),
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
  let endpointId: string;
  let commandId: string;
  let dashboardUserToken: string;

  beforeAll(async () => {
    // Generate an authorized dashboard user token with required permissions
    dashboardUserToken = await jwtService.signAsync({
      sub: 'dashboard-admin-1',
      email: 'admin@vorqara.com',
      role: 'SUPER_ADMIN',
      permissions: ['devices:read', 'devices:update', 'endpoint:scan', 'endpoint:isolate'],
    });
  });

  // -------------------------------------------------------------
  // Step 1: Agent Authentication
  // -------------------------------------------------------------
  describe('1. Agent Authentication (/api/agent-auth/login)', () => {
    it('should reject agent authentication if required fields are missing', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          registrationKey: 'vorqara-agent-dev',
          // Missing hostname, operatingSystem, agentVersion
        })
        .expect(400);

      expect(response.body.message).toContain('hostname must be a string');
    });

    it('should reject invalid registration key', async () => {
      await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          registrationKey: 'invalid-secret-key',
          hostname: 'WIN-TEST-01',
          operatingSystem: 'WINDOWS',
          agentVersion: '0.1.0',
        })
        .expect(401);
    });

    it('should authenticate successfully with valid DTO and return Bearer token', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          registrationKey: 'vorqara-agent-dev',
          hostname: 'WIN-TEST-01',
          operatingSystem: 'WINDOWS',
          agentVersion: '0.1.0',
        })
        .expect(201);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('tokenType', 'Bearer');
      agentToken = response.body.accessToken;

      // Verify token type claim is 'agent'
      const decoded: any = jwtService.decode(agentToken);
      expect(decoded.type).toBe('agent');
      expect(decoded.hostname).toBe('WIN-TEST-01');
    });
  });

  // -------------------------------------------------------------
  // Step 2: Endpoint Registration
  // -------------------------------------------------------------
  describe('2. Endpoint Registration (/api/endpoints)', () => {
    it('should reject unauthenticated registration requests', async () => {
      await request(app.getHttpServer())
        .post('/api/endpoints')
        .send({
          hostname: 'WIN-TEST-01',
          operatingSystem: 'WINDOWS',
        })
        .expect(401);
    });

    it('should reject registration with invalid / snake_case fields (forbidNonWhitelisted)', async () => {
      await request(app.getHttpServer())
        .post('/api/endpoints')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          hostname: 'WIN-TEST-01',
          operating_system: 'WINDOWS', // Unwhitelisted snake_case
        })
        .expect(400);
    });

    it('should register successfully with camelCase payload and return endpoint ID', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/endpoints')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          hostname: 'WIN-TEST-01',
          deviceName: 'Stephen Workstation',
          operatingSystem: OperatingSystem.WINDOWS,
          osVersion: 'Windows 11 Pro 24H2',
          agentVersion: '0.1.0',
          serialNumber: 'ABC123456789',
          ipAddress: '192.168.1.100',
          macAddress: '00:1A:2B:3C:4D:5E',
          username: 'Stephen',
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.hostname).toBe('WIN-TEST-01');
      endpointId = response.body.id;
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
      expect(mockEndpoints.get(endpointId).status).toBe(EndpointStatus.ONLINE);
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
        .send({
          command: 'rmdir /s /q C:\\Windows',
        })
        .expect(400);
    });

    it('should dispatch whitelisted command and assign PENDING status', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${endpointId}`)
        .set('Authorization', `Bearer ${dashboardUserToken}`)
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

    it('should reject polling for a non-existent endpoint with 404', async () => {
      await request(app.getHttpServer())
        .get('/api/endpoint-commands/non-existent-endpoint/pending')
        .set('Authorization', `Bearer ${agentToken}`)
        .expect(404);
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
        .expect(200);

      expect(response.body.status).toBe(CommandStatus.COMPLETED);
      expect(response.body.output).toBeDefined();
    });
  });

  // -------------------------------------------------------------
  // Step 8: Security Boundary & Privilege Separation Verification
  // -------------------------------------------------------------
  describe('8. Privilege Separation & Security Boundaries', () => {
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
