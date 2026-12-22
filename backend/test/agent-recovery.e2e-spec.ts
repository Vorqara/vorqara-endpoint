import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AgentAuthController } from '../src/modules/agent-auth/agent-auth.controller';
import { AgentAuthService } from '../src/modules/agent-auth/agent-auth.service';
import { EnrollmentTokensController } from '../src/modules/enrollment-tokens/enrollment-tokens.controller';
import { EnrollmentTokensService } from '../src/modules/enrollment-tokens/enrollment-tokens.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { TenantGuard } from '../src/common/guards/tenant.guard';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { AgentJwtGuard } from '../src/common/guards/agent-jwt.guard';
import { PrismaService } from '../src/database/prisma.service';

describe('Agent credential recovery routes (e2e)', () => {
  let app: INestApplication;
  const agentAuthService = {
    recoverSecret: jest.fn().mockResolvedValue({
      endpointId: 'endpoint-1',
      operationId: '638a5453-90e5-4db4-bc28-9c55cfd49992',
      deviceSecret: 'replacement-secret',
    }),
  };
  const enrollmentTokensService = {
    enrollEndpoint: jest.fn().mockImplementation((dto) =>
      Promise.resolve({
        operationId: dto.operationId,
        endpointId: 'endpoint-1',
        organizationId: 'org-1',
        deviceSecret: 'issued-secret',
      }),
    ),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AgentAuthController, EnrollmentTokensController],
      providers: [
        { provide: AgentAuthService, useValue: agentAuthService },
        { provide: EnrollmentTokensService, useValue: enrollmentTokensService },
        { provide: JwtAuthGuard, useValue: { canActivate: () => true } },
        { provide: TenantGuard, useValue: { canActivate: () => true } },
        { provide: PermissionsGuard, useValue: { canActivate: () => true } },
        { provide: AgentJwtGuard, useValue: { canActivate: () => true } },
        {
          provide: PrismaService,
          useValue: { organizationMember: { findFirst: jest.fn() } },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('passes an idempotency operation id through enrollment', async () => {
    const body = {
      operationId: 'dcbf77d6-486a-4bf3-aea3-c62d6ab28e52',
      enrollmentToken: 'vorq_enroll_test-token',
      hostname: 'WIN-01',
    };

    await request(app.getHttpServer())
      .post('/agent/enroll')
      .send(body)
      .expect(201)
      .expect(({ body: response }) => {
        expect(response.operationId).toBe(body.operationId);
        expect(response.organizationId).toBe('org-1');
      });

    expect(enrollmentTokensService.enrollEndpoint).toHaveBeenCalledWith(body);
  });

  it('exposes rotation recovery only through endpoint-bound proof fields', async () => {
    const body = {
      endpointId: 'endpoint-1',
      operationId: '638a5453-90e5-4db4-bc28-9c55cfd49992',
      currentDeviceSecret: 'previous-secret',
    };

    await request(app.getHttpServer())
      .post('/agent-auth/rotate-secret/recover')
      .send(body)
      .expect(201)
      .expect(({ body: response }) => {
        expect(response.endpointId).toBe(body.endpointId);
        expect(response.operationId).toBe(body.operationId);
      });

    expect(agentAuthService.recoverSecret).toHaveBeenCalledWith(
      body.endpointId,
      body.operationId,
      body.currentDeviceSecret,
    );
  });
});
