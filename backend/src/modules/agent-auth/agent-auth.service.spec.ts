import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { EndpointStatus } from '@prisma/client';

import { AgentAuthService } from './agent-auth.service';
import { PrismaService } from '../../database/prisma.service';

describe('AgentAuthService', () => {
  let service: AgentAuthService;
  let jwtService: {
    signAsync: jest.Mock;
  };
  let prisma: {
    $transaction: jest.Mock;
    endpoint: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    agentCredentialRecovery: {
      findUnique: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
      findMany: jest.Mock;
      deleteMany: jest.Mock;
      update: jest.Mock;
    };
    enrollmentRecovery: {
      deleteMany: jest.Mock;
      updateMany: jest.Mock;
    };
    securityAuditEvent: {
      create: jest.Mock;
    };
  };

  beforeEach(async () => {
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('mock-agent-jwt'),
    };
    prisma = {
      $transaction: jest.fn(),
      endpoint: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      agentCredentialRecovery: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        update: jest.fn(),
      },
      enrollmentRecovery: {
        deleteMany: jest.fn(),
        updateMany: jest.fn(),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };
    prisma.$transaction.mockImplementation((callback) =>
      callback({
        endpoint: prisma.endpoint,
        agentCredentialRecovery: prisma.agentCredentialRecovery,
        enrollmentRecovery: prisma.enrollmentRecovery,
        securityAuditEvent: prisma.securityAuditEvent,
      }),
    );
    process.env.AGENT_RECOVERY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
      'base64',
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentAuthService,
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<AgentAuthService>(AgentAuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects missing endpoint identity instead of issuing an unbound token', async () => {
    await expect(
      service.login({ endpointId: '', deviceSecret: '' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.endpoint.findUnique).not.toHaveBeenCalled();
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  describe('Per-Device Secret Authentication', () => {
    it('should reject endpoints without an organization association', async () => {
      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-unbound',
        organizationId: ' ',
        status: EndpointStatus.ONLINE,
        deviceSecretHash: 'hash',
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      await expect(
        service.login({
          endpointId: 'ep-unbound',
          deviceSecret: 'secret',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    });

    it('should authenticate with valid endpointId and deviceSecret', async () => {
      const rawSecret = 'vorq_devsec_test123456';
      const hash = await bcrypt.hash(rawSecret, 10);

      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-123',
        organizationId: 'org-1',
        hostname: 'WIN-TEST',
        operatingSystem: 'WINDOWS',
        agentVersion: '0.4.0',
        status: EndpointStatus.ONLINE,
        deviceSecretHash: hash,
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      prisma.endpoint.update.mockResolvedValue({});

      const result = await service.login({
        endpointId: 'ep-123',
        deviceSecret: rawSecret,
      });

      expect(result.accessToken).toBe('mock-agent-jwt');
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: 'ep-123',
          organizationId: 'org-1',
          credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z').getTime(),
          type: 'agent',
        }),
      );
    });

    it('should reject invalid deviceSecret', async () => {
      const hash = await bcrypt.hash('correct-secret', 10);

      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-123',
        organizationId: 'org-1',
        status: EndpointStatus.ONLINE,
        deviceSecretHash: hash,
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      await expect(
        service.login({
          endpointId: 'ep-123',
          deviceSecret: 'wrong-secret',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should reject login for revoked endpoint', async () => {
      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-revoked',
        organizationId: 'org-1',
        status: EndpointStatus.RETIRED,
        credentialRevokedAt: new Date(),
        deviceSecretHash: 'hash',
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      await expect(
        service.login({
          endpointId: 'ep-revoked',
          deviceSecret: 'secret',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('records secret rotation without persisting the returned secret', async () => {
      const currentSecret = 'current-device-secret';
      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-rotate',
        organizationId: 'org-1',
        status: EndpointStatus.ONLINE,
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
        deviceSecretHash: await bcrypt.hash(currentSecret, 10),
      });

      const result = await service.rotateSecret(
        'ep-rotate',
        'bb65950e-7de7-45bc-94cc-8ce765998fe8',
        currentSecret,
      );

      expect(result.deviceSecret).toMatch(/^vorq_devsec_[a-f0-9]{64}$/);
      expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizationId: 'org-1',
          actorId: 'ep-rotate',
          eventType: 'DEVICE_SECRET_ROTATION_INITIATED',
          targetId: 'ep-rotate',
          outcome: 'SUCCESS',
        }),
      });
      expect(
        JSON.stringify(prisma.securityAuditEvent.create.mock.calls[0][0]),
      ).not.toContain(result.deviceSecret);
    });

    it('replays the same operation id without rotating the credential twice', async () => {
      const currentSecret = 'current-device-secret';
      const endpoint = {
        id: 'ep-rotate',
        organizationId: 'org-1',
        status: EndpointStatus.ONLINE,
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
        deviceSecretHash: await bcrypt.hash(currentSecret, 10),
      };
      prisma.endpoint.findUnique.mockResolvedValue(endpoint);
      prisma.endpoint.findFirst.mockResolvedValue({ id: 'ep-rotate' });
      let recovery: any;
      prisma.agentCredentialRecovery.findUnique.mockImplementation(() =>
        Promise.resolve(recovery ?? null),
      );
      prisma.agentCredentialRecovery.create.mockImplementation(({ data }) => {
        recovery = { id: 'recovery-1', ...data };
        return Promise.resolve(recovery);
      });

      const first = await service.rotateSecret(
        'ep-rotate',
        '8a9523f4-893d-4920-aa9a-86b1d21c24ac',
        currentSecret,
      );
      const retry = await service.rotateSecret(
        'ep-rotate',
        '8a9523f4-893d-4920-aa9a-86b1d21c24ac',
        currentSecret,
      );

      expect(retry).toEqual(first);
      expect(prisma.endpoint.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.agentCredentialRecovery.create).toHaveBeenCalledTimes(1);
    });

    it('serializes concurrent rotations through credential-version compare-and-swap', async () => {
      const currentSecret = 'current-device-secret';
      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-rotate',
        organizationId: 'org-1',
        status: EndpointStatus.ONLINE,
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
        deviceSecretHash: await bcrypt.hash(currentSecret, 10),
      });
      prisma.endpoint.findFirst.mockResolvedValue({ id: 'ep-rotate' });

      let recovery: any;
      let updates = 0;
      prisma.agentCredentialRecovery.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockImplementation(() => Promise.resolve(recovery ?? null));
      prisma.endpoint.updateMany.mockImplementation(() =>
        Promise.resolve({ count: updates++ === 0 ? 1 : 0 }),
      );
      prisma.agentCredentialRecovery.create.mockImplementation(({ data }) => {
        recovery = { id: 'recovery-1', ...data };
        return Promise.resolve(recovery);
      });

      const operationId = 'c3ecb28e-2bed-4aeb-93f6-8ca0c60ef273';
      const [first, retry] = await Promise.all([
        service.rotateSecret('ep-rotate', operationId, currentSecret),
        service.rotateSecret('ep-rotate', operationId, currentSecret),
      ]);

      expect(first.deviceSecret).toBe(retry.deviceSecret);
      expect(prisma.agentCredentialRecovery.create).toHaveBeenCalledTimes(1);
      expect(prisma.endpoint.updateMany).toHaveBeenCalledTimes(2);
    });

    it('recovers the encrypted replacement using the previous endpoint secret', async () => {
      const currentSecret = 'current-device-secret';
      prisma.agentCredentialRecovery.findUnique.mockResolvedValue({
        id: 'recovery-1',
        operationId: '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
        endpointId: 'ep-rotate',
        organizationId: 'org-1',
        previousSecretHash: await bcrypt.hash(currentSecret, 10),
        rotatedIssuedAt: new Date('2026-01-02T00:00:00.000Z'),
        replacementCiphertext: require('./credential-recovery.crypto').encryptRecoverySecret(
          'replacement-secret',
        ),
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.endpoint.findFirst.mockResolvedValue({ id: 'ep-rotate' });

      const result = await service.recoverSecret(
        'ep-rotate',
        '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
        currentSecret,
      );

      expect(result.deviceSecret).toBe('replacement-secret');
      expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventType: 'DEVICE_SECRET_ROTATION_RECOVERED',
          }),
        }),
      );
    });

    it('rejects recovery when its credential version has been superseded', async () => {
      const currentSecret = 'previous-device-secret';
      const rotatedIssuedAt = new Date('2026-01-02T00:00:00.000Z');
      prisma.agentCredentialRecovery.findUnique.mockResolvedValue({
        id: 'recovery-stale',
        operationId: '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
        endpointId: 'ep-rotate',
        organizationId: 'org-1',
        previousSecretHash: await bcrypt.hash(currentSecret, 10),
        rotatedIssuedAt,
        replacementCiphertext: require('./credential-recovery.crypto').encryptRecoverySecret(
          'superseded-secret',
        ),
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.endpoint.findFirst.mockResolvedValue(null);

      await expect(
        service.recoverSecret(
          'ep-rotate',
          '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
          currentSecret,
        ),
      ).rejects.toThrow('Endpoint credentials are no longer active.');

      expect(prisma.endpoint.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ credentialIssuedAt: rotatedIssuedAt }),
        }),
      );
      expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventType: 'DEVICE_SECRET_ROTATION_RECOVERY_FAILED',
            outcome: 'FAILURE',
          }),
        }),
      );
    });

    it('rejects replay when its credential version has been superseded', async () => {
      const currentSecret = 'previous-device-secret';
      const rotatedIssuedAt = new Date('2026-01-02T00:00:00.000Z');
      prisma.agentCredentialRecovery.findUnique.mockResolvedValue({
        id: 'recovery-stale',
        operationId: '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
        endpointId: 'ep-rotate',
        organizationId: 'org-1',
        previousSecretHash: await bcrypt.hash(currentSecret, 10),
        rotatedIssuedAt,
        replacementCiphertext: require('./credential-recovery.crypto').encryptRecoverySecret(
          'superseded-secret',
        ),
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.endpoint.findFirst.mockResolvedValue(null);

      await expect(
        service.rotateSecret(
          'ep-rotate',
          '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
          currentSecret,
        ),
      ).rejects.toThrow('Endpoint credentials are no longer active.');

      expect(prisma.endpoint.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ credentialIssuedAt: rotatedIssuedAt }),
        }),
      );
      expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventType: 'DEVICE_SECRET_ROTATION_RECOVERY_FAILED',
            outcome: 'FAILURE',
          }),
        }),
      );
    });

    it('rejects recovery without the endpoint-bound previous credential', async () => {
      prisma.agentCredentialRecovery.findUnique.mockResolvedValue({
        id: 'recovery-1',
        operationId: '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
        endpointId: 'ep-rotate',
        organizationId: 'org-1',
        previousSecretHash: await bcrypt.hash('correct-secret', 10),
        replacementCiphertext: 'not-returned',
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(
        service.recoverSecret(
          'ep-rotate',
          '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
          'wrong-secret',
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.endpoint.findFirst).not.toHaveBeenCalled();
      expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventType: 'DEVICE_SECRET_ROTATION_RECOVERY_FAILED',
            outcome: 'FAILURE',
          }),
        }),
      );
    });

    it('rolls back an expired unacknowledged rotation without changing endpoint lifecycle', async () => {
      const expired = {
        id: 'recovery-1',
        operationId: '4bf847bd-79f8-41d1-ae95-dbef9a761d6b',
        endpointId: 'ep-rotate',
        organizationId: 'org-1',
        previousSecretHash: 'old-hash',
        previousIssuedAt: new Date('2025-01-01T00:00:00.000Z'),
        rotatedIssuedAt: new Date('2025-01-02T00:00:00.000Z'),
        replacementCiphertext: 'ciphertext',
        expiresAt: new Date(Date.now() - 1_000),
        completedAt: null,
      };
      prisma.agentCredentialRecovery.findUnique.mockResolvedValue(expired);

      await expect(
        service.recoverSecret(
          'ep-rotate',
          expired.operationId,
          'old-secret',
        ),
      ).rejects.toThrow('previous credential was restored');

      expect(prisma.endpoint.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            credentialIssuedAt: expired.rotatedIssuedAt,
          }),
          data: {
            deviceSecretHash: 'old-hash',
            credentialIssuedAt: expired.previousIssuedAt,
          },
        }),
      );
      expect(prisma.agentCredentialRecovery.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            previousSecretHash: null,
            replacementCiphertext: null,
          }),
        }),
      );
    });

    it('fails secret rotation when the audit record cannot be persisted', async () => {
      const currentSecret = 'current-device-secret';
      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-rotate',
        organizationId: 'org-1',
        status: EndpointStatus.ONLINE,
        credentialRevokedAt: null,
        credentialIssuedAt: new Date('2026-01-01T00:00:00.000Z'),
        deviceSecretHash: await bcrypt.hash(currentSecret, 10),
      });
      prisma.securityAuditEvent.create.mockRejectedValue(
        new Error('Audit persistence unavailable'),
      );

      await expect(
        service.rotateSecret(
          'ep-rotate',
          'bb65950e-7de7-45bc-94cc-8ce765998fe8',
          currentSecret,
        ),
      ).rejects.toThrow('Audit persistence unavailable');
    });
  });
});
