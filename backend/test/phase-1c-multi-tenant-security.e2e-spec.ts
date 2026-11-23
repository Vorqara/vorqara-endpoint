// Ensure test environment variables are set before any NestJS modules evaluate
process.env.JWT_SECRET = 'test-jwt-secret-for-phase-1c-multi-tenant-32chars';
process.env.AGENT_REGISTRATION_KEY = 'vorqara-agent-dev';

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { EndpointStatus, CommandStatus, OperatingSystem } from '@prisma/client';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

// Patch BigInt serialization for tests as in main.ts
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

describe('Phase 1C: Multi-Tenant Architecture & Secure Device Enrollment (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  // In-memory mock database state
  const mockOrganizations = new Map<string, any>();
  const mockMembers = new Map<string, any>();
  const mockTokens = new Map<string, any>();
  const mockEndpoints = new Map<string, any>();
  const mockCommands = new Map<string, any>();
  const mockHealth = new Map<string, any>();

  const mockPrismaService = {
    $transaction: jest.fn().mockImplementation(async (callback) => {
      return callback(mockPrismaService);
    }),

    organization: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        return Promise.resolve(mockOrganizations.get(where.id) || null);
      }),
      findMany: jest.fn().mockImplementation(() => {
        return Promise.resolve(Array.from(mockOrganizations.values()));
      }),
      create: jest.fn().mockImplementation(({ data }) => {
        const id = data.id || `org-${Date.now()}`;
        const record = { id, ...data, createdAt: new Date() };
        mockOrganizations.set(id, record);
        return Promise.resolve(record);
      }),
    },

    organizationMember: {
      findFirst: jest.fn().mockImplementation(({ where }) => {
        for (const member of mockMembers.values()) {
          if (where.userId && member.userId !== where.userId) continue;
          if (where.organizationId && member.organizationId !== where.organizationId) continue;
          return Promise.resolve(member);
        }
        return Promise.resolve(null);
      }),
      create: jest.fn().mockImplementation(({ data }) => {
        const id = `mem-${Date.now()}`;
        const record = { id, ...data };
        mockMembers.set(id, record);
        return Promise.resolve(record);
      }),
    },

    enrollmentToken: {
      create: jest.fn().mockImplementation(({ data }) => {
        const id = `tok-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const record = {
          id,
          ...data,
          usedCount: data.usedCount || 0,
          isActive: data.isActive !== undefined ? data.isActive : true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        mockTokens.set(id, record);
        return Promise.resolve(record);
      }),
      findFirst: jest.fn().mockImplementation(({ where }) => {
        for (const token of mockTokens.values()) {
          if (where.id && token.id !== where.id) continue;
          if (where.tokenHash && token.tokenHash !== where.tokenHash) continue;
          if (where.organizationId && token.organizationId !== where.organizationId) continue;
          if (where.isActive !== undefined && token.isActive !== where.isActive) continue;
          if (where.expiresAt?.gt && token.expiresAt <= where.expiresAt.gt) continue;
          return Promise.resolve(token);
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn().mockImplementation(({ where }) => {
        const list = Array.from(mockTokens.values()).filter((t) => {
          if (where.organizationId && t.organizationId !== where.organizationId) return false;
          return true;
        });
        return Promise.resolve(list);
      }),
      update: jest.fn().mockImplementation(({ where, data }) => {
        const existing = mockTokens.get(where.id);
        if (!existing) return Promise.resolve(null);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        mockTokens.set(where.id, updated);
        return Promise.resolve(updated);
      }),
      updateMany: jest.fn().mockImplementation(({ where, data }) => {
        let count = 0;
        for (const token of mockTokens.values()) {
          if (where.id && token.id !== where.id) continue;
          if (where.tokenHash && token.tokenHash !== where.tokenHash) continue;
          if (where.isActive !== undefined && token.isActive !== where.isActive) continue;
          if (where.usedCount?.lt !== undefined && token.usedCount >= where.usedCount.lt) continue;
          if (where.expiresAt?.gt !== undefined && token.expiresAt <= where.expiresAt.gt) continue;

          if (data.usedCount?.increment) {
            token.usedCount += data.usedCount.increment;
          }
          if (data.isActive !== undefined) {
            token.isActive = data.isActive;
          }
          count++;
        }
        return Promise.resolve({ count });
      }),
    },

    endpoint: {
      create: jest.fn().mockImplementation(({ data }) => {
        const id = `ep-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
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
          const ep = mockEndpoints.get(where.id);
          if (!ep) return Promise.resolve(null);
          if (where.organizationId && ep.organizationId !== where.organizationId) {
            return Promise.resolve(null);
          }
          return Promise.resolve(ep);
        }
        for (const ep of mockEndpoints.values()) {
          if (where.organizationId && ep.organizationId !== where.organizationId) continue;
          return Promise.resolve(ep);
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
      findUnique: jest.fn().mockImplementation(({ where }) => {
        const cmd = mockCommands.get(where.id);
        if (!cmd) return Promise.resolve(null);
        const ep = mockEndpoints.get(cmd.endpointId);
        return Promise.resolve({ ...cmd, endpoint: ep });
      }),
      findMany: jest.fn().mockImplementation(({ where }) => {
        const list = Array.from(mockCommands.values()).filter((c) => {
          if (where.endpointId && c.endpointId !== where.endpointId) return false;
          if (where.status && c.status !== where.status) return false;
          return true;
        });
        return Promise.resolve(list);
      }),
    },

    endpointHealth: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        return Promise.resolve(mockHealth.get(where.endpointId) || null);
      }),
      upsert: jest.fn().mockImplementation(({ where, create, update }) => {
        const existing = mockHealth.get(where.endpointId);
        const record = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: `health-${Date.now()}`, ...create, createdAt: new Date(), updatedAt: new Date() };
        mockHealth.set(where.endpointId, record);
        return Promise.resolve(record);
      }),
    },

    user: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        return Promise.resolve({ id: where.id, role: 'USER' });
      }),
    },

    role: {
      findFirst: jest.fn().mockResolvedValue({ id: 'role-org-admin', name: 'ORG_ADMIN' }),
    },
  };

  // Test setup variables
  const orgAlphaId = 'org-alpha-111';
  const orgBetaId = 'org-beta-222';
  const userAlphaId = 'user-alpha-999';
  const userBetaId = 'user-beta-888';

  let userAlphaToken: string;
  let userBetaToken: string;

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

    // Populate mock organizations and memberships
    mockOrganizations.set(orgAlphaId, {
      id: orgAlphaId,
      name: 'Alpha Corp',
      slug: 'alpha-corp',
    });
    mockOrganizations.set(orgBetaId, {
      id: orgBetaId,
      name: 'Beta LLC',
      slug: 'beta-llc',
    });

    mockMembers.set(`mem-alpha`, {
      id: 'mem-alpha',
      organizationId: orgAlphaId,
      userId: userAlphaId,
      roleId: 'role-org-admin',
      isOwner: true,
    });
    mockMembers.set(`mem-beta`, {
      id: 'mem-beta',
      organizationId: orgBetaId,
      userId: userBetaId,
      roleId: 'role-org-admin',
      isOwner: true,
    });

    // Generate valid JWTs with full permissions for the users
    const allPermissions = [
      'devices:create',
      'devices:read',
      'devices:update',
      'devices:delete',
      'organizations:read',
      'organizations:update',
      'endpoint:isolate',
      'endpoint:restore',
      'endpoint:scan',
    ];

    userAlphaToken = await jwtService.signAsync({
      sub: userAlphaId,
      email: 'admin@alpha.com',
      role: 'ORG_ADMIN',
      permissions: allPermissions,
    });

    userBetaToken = await jwtService.signAsync({
      sub: userBetaId,
      email: 'admin@beta.com',
      role: 'ORG_ADMIN',
      permissions: allPermissions,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  // =========================================================================
  // Requirement 1 & 4: Secure Enrollment Token Generation & Usage Limits
  // =========================================================================
  describe('1. Secure Enrollment Tokens (Generation, Single-Use, Max-Uses, Expiration)', () => {
    let singleUseRawToken: string;
    let multiUseRawToken: string;

    it('Org Admin should generate a cryptographically secure enrollment token', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/organizations/${orgAlphaId}/enrollment-tokens`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .send({
          name: 'Executive Workstations',
          maxUses: 1,
          expiresInDays: 7,
        })
        .expect(201);

      expect(response.body.rawToken).toBeDefined();
      expect(response.body.rawToken).toMatch(/^vorq_enroll_[a-f0-9]{64}$/);
      expect(response.body.maxUses).toBe(1);
      expect(response.body.usedCount).toBe(0);

      singleUseRawToken = response.body.rawToken;
    });

    it('Enrollment with single-use token should succeed on first attempt and return deviceSecret', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: singleUseRawToken,
          hostname: 'WIN-ALPHA-PC01',
          operatingSystem: OperatingSystem.WINDOWS,
          agentVersion: '0.4.0',
        })
        .expect(201);

      expect(response.body.endpointId).toBeDefined();
      expect(response.body.organizationId).toBe(orgAlphaId);
      expect(response.body.deviceSecret).toMatch(/^vorq_devsec_[a-f0-9]{64}$/);
    });

    it('Second enrollment attempt with single-use token must be REJECTED (Reuse Prevention)', async () => {
      await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: singleUseRawToken,
          hostname: 'WIN-ALPHA-PC02',
          operatingSystem: OperatingSystem.WINDOWS,
          agentVersion: '0.4.0',
        })
        .expect(409); // Conflict: max uses exceeded
    });

    it('Enrollment token with maxUses=2 should succeed twice and fail on the 3rd attempt', async () => {
      const tokenRes = await request(app.getHttpServer())
        .post(`/api/organizations/${orgAlphaId}/enrollment-tokens`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .send({
          name: 'Dual Rollout',
          maxUses: 2,
          expiresInDays: 7,
        })
        .expect(201);

      multiUseRawToken = tokenRes.body.rawToken;

      // 1st attempt -> OK
      await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: multiUseRawToken,
          hostname: 'PC-1',
          operatingSystem: OperatingSystem.WINDOWS,
        })
        .expect(201);

      // 2nd attempt -> OK
      await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: multiUseRawToken,
          hostname: 'PC-2',
          operatingSystem: OperatingSystem.WINDOWS,
        })
        .expect(201);

      // 3rd attempt -> Must fail (409)
      await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: multiUseRawToken,
          hostname: 'PC-3',
          operatingSystem: OperatingSystem.WINDOWS,
        })
        .expect(409);
    });

    it('Expired enrollment token must be REJECTED', async () => {
      // Create manually expired token in mock
      const expiredRaw = `vorq_enroll_${crypto.randomBytes(32).toString('hex')}`;
      const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
      const expiredId = `tok-expired-${Date.now()}`;

      mockTokens.set(expiredId, {
        id: expiredId,
        organizationId: orgAlphaId,
        name: 'Old Token',
        tokenHash: expiredHash,
        maxUses: 10,
        usedCount: 0,
        isActive: true,
        expiresAt: new Date(Date.now() - 10000), // Expired in past
      });

      await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: expiredRaw,
          hostname: 'EXPIRED-PC',
          operatingSystem: OperatingSystem.WINDOWS,
        })
        .expect(409);
    });

    it('Revoked enrollment token must be REJECTED', async () => {
      // Create token
      const tokenRes = await request(app.getHttpServer())
        .post(`/api/organizations/${orgAlphaId}/enrollment-tokens`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .send({ name: 'To Be Revoked', maxUses: 5 })
        .expect(201);

      const rawTok = tokenRes.body.rawToken;
      const tokId = tokenRes.body.id;

      // Revoke it
      await request(app.getHttpServer())
        .delete(`/api/organizations/${orgAlphaId}/enrollment-tokens/${tokId}`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .expect(200);

      // Attempt enrollment -> Must fail (409)
      await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: rawTok,
          hostname: 'REVOKED-PC',
          operatingSystem: OperatingSystem.WINDOWS,
        })
        .expect(409);
    });
  });

  // =========================================================================
  // Requirement 2: Device Credentials (bcrypt, Rotation, Revocation)
  // =========================================================================
  describe('2. Device Credential Lifecycle (Authentication, Rotation, Revocation)', () => {
    let testEndpointId: string;
    let initialSecret: string;
    let agentToken: string;

    beforeAll(async () => {
      // Enroll a fresh device
      const tokenRes = await request(app.getHttpServer())
        .post(`/api/organizations/${orgAlphaId}/enrollment-tokens`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .send({ name: 'Device Credential Test', maxUses: 1 })
        .expect(201);

      const enrollRes = await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: tokenRes.body.rawToken,
          hostname: 'WIN-CRED-TEST',
          operatingSystem: OperatingSystem.WINDOWS,
        })
        .expect(201);

      testEndpointId = enrollRes.body.endpointId;
      initialSecret = enrollRes.body.deviceSecret;
    });

    it('Agent should authenticate using endpointId + deviceSecret', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          endpointId: testEndpointId,
          deviceSecret: initialSecret,
        })
        .expect(201);

      expect(response.body.accessToken).toBeDefined();
      expect(response.body.tokenType).toBe('Bearer');
      agentToken = response.body.accessToken;
    });

    it('Authentication with wrong deviceSecret must be REJECTED', async () => {
      await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          endpointId: testEndpointId,
          deviceSecret: 'vorq_devsec_wrong_invalid_secret_value',
        })
        .expect(401);
    });

    it('Agent should be able to rotate device secret using active credentials', async () => {
      const rotateRes = await request(app.getHttpServer())
        .post('/api/agent-auth/rotate-secret')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          currentDeviceSecret: initialSecret,
        })
        .expect(201);

      const newSecret = rotateRes.body.deviceSecret;
      expect(newSecret).toBeDefined();
      expect(newSecret).not.toBe(initialSecret);

      // Old secret must now fail
      await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          endpointId: testEndpointId,
          deviceSecret: initialSecret,
        })
        .expect(401);

      // New secret must succeed
      const newLogin = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          endpointId: testEndpointId,
          deviceSecret: newSecret,
        })
        .expect(201);

      expect(newLogin.body.accessToken).toBeDefined();
    });

    it('Revoked endpoint credentials must reject subsequent login attempts', async () => {
      // Org admin revokes endpoint credentials
      await request(app.getHttpServer())
        .post(`/api/endpoints/${testEndpointId}/revoke-credentials`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .expect(201);

      // Any login attempt must fail
      await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          endpointId: testEndpointId,
          deviceSecret: initialSecret,
        })
        .expect(401);
    });
  });

  // =========================================================================
  // Requirement 3: Strict Multi-Tenant Isolation & IDOR Prevention
  // =========================================================================
  describe('3. Strict Multi-Tenant Isolation (Cross-Tenant Rejection & IDOR Protection)', () => {
    let alphaEndpointId: string;
    let betaEndpointId: string;

    beforeAll(async () => {
      // Enroll Endpoint in Org Alpha
      const tokAlpha = await request(app.getHttpServer())
        .post(`/api/organizations/${orgAlphaId}/enrollment-tokens`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .send({ name: 'Alpha Device', maxUses: 1 });

      const enrAlpha = await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: tokAlpha.body.rawToken,
          hostname: 'ALPHA-SERVER-01',
          operatingSystem: OperatingSystem.WINDOWS,
        });
      alphaEndpointId = enrAlpha.body.endpointId;

      // Enroll Endpoint in Org Beta
      const tokBeta = await request(app.getHttpServer())
        .post(`/api/organizations/${orgBetaId}/enrollment-tokens`)
        .set('Authorization', `Bearer ${userBetaToken}`)
        .set('x-organization-id', orgBetaId)
        .send({ name: 'Beta Device', maxUses: 1 });

      const enrBeta = await request(app.getHttpServer())
        .post('/api/agent/enroll')
        .send({
          enrollmentToken: tokBeta.body.rawToken,
          hostname: 'BETA-SERVER-01',
          operatingSystem: OperatingSystem.WINDOWS,
        });
      betaEndpointId = enrBeta.body.endpointId;
    });

    it('User Alpha should list only Org Alpha endpoints (Org Beta omitted)', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/endpoints')
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .expect(200);

      const ids = response.body.map((e: any) => e.id);
      expect(ids).toContain(alphaEndpointId);
      expect(ids).not.toContain(betaEndpointId);
    });

    it('User Alpha attempting to read Org Beta endpoint by ID must receive 404 (IDOR Prevention)', async () => {
      await request(app.getHttpServer())
        .get(`/api/endpoints/${betaEndpointId}`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .expect(404);
    });

    it('User Alpha attempting to queue command on Org Beta endpoint must be REJECTED (404)', async () => {
      await request(app.getHttpServer())
        .post(`/api/endpoint-commands/${betaEndpointId}`)
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgAlphaId)
        .send({
          command: 'GET_SYSTEM_INFO',
        })
        .expect(404);
    });

    it('User Beta attempting to isolate Org Alpha endpoint must receive 404', async () => {
      await request(app.getHttpServer())
        .patch(`/api/endpoints/${alphaEndpointId}/isolate`)
        .set('Authorization', `Bearer ${userBetaToken}`)
        .set('x-organization-id', orgBetaId)
        .expect(404);
    });

    it('User attempting to select an organization where they have no membership must receive 403 Forbidden', async () => {
      // User Alpha tries to masquerade as Org Beta using X-Organization-Id
      await request(app.getHttpServer())
        .get('/api/endpoints')
        .set('Authorization', `Bearer ${userAlphaToken}`)
        .set('x-organization-id', orgBetaId) // User Alpha is NOT a member of Org Beta!
        .expect(403);
    });
  });

  // =========================================================================
  // Requirement 4: Legacy Endpoint Compatibility
  // =========================================================================
  describe('4. Legacy Endpoint Transition Compatibility', () => {
    it('Legacy agent authenticating with registrationKey should succeed during transition', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/agent-auth/login')
        .send({
          registrationKey: 'vorqara-agent-dev',
          hostname: 'LEGACY-BETA-PC',
          operatingSystem: 'WINDOWS',
          agentVersion: '0.1.0',
        })
        .expect(201);

      expect(response.body.accessToken).toBeDefined();
      expect(response.body.tokenType).toBe('Bearer');
    });
  });
});
