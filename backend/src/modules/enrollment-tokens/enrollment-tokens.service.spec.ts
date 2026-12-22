import { UnauthorizedException } from '@nestjs/common';
import { EndpointStatus, OperatingSystem } from '@prisma/client';
import { EnrollmentTokensService } from './enrollment-tokens.service';
import { PrismaService } from '../../database/prisma.service';

describe('EnrollmentTokensService recovery', () => {
  let service: EnrollmentTokensService;
  let prisma: any;
  let recoveryRecord: any;
  const rawToken = `vorq_enroll_${'a'.repeat(64)}`;
  const tokenHash = require('crypto')
    .createHash('sha256')
    .update(rawToken)
    .digest('hex');
  const operationId = 'c2240cd4-2bcf-47dc-9e2b-2a994617c7c0';

  beforeEach(() => {
    recoveryRecord = null;
    process.env.AGENT_RECOVERY_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString(
      'base64',
    );
    prisma = {
      $transaction: jest.fn(),
      enrollmentToken: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'token-1',
          organizationId: 'org-1',
          tokenHash,
          isActive: true,
          expiresAt: new Date(Date.now() + 60_000),
          usedCount: 0,
          maxUses: 1,
        }),
        findUnique: jest
          .fn()
          .mockImplementation(() => Promise.resolve({ tokenHash })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      enrollmentRecovery: {
        findUnique: jest
          .fn()
          .mockImplementation(() => Promise.resolve(recoveryRecord)),
        create: jest.fn().mockImplementation(({ data }) => {
          recoveryRecord = { id: 'recovery-1', ...data };
          return Promise.resolve(recoveryRecord);
        }),
        update: jest.fn().mockImplementation(({ data }) => {
          recoveryRecord = { ...recoveryRecord, ...data };
          return Promise.resolve(recoveryRecord);
        }),
      },
      endpoint: {
        create: jest.fn().mockResolvedValue({
          id: 'endpoint-1',
          organizationId: 'org-1',
        }),
        findFirst: jest.fn().mockResolvedValue({
          id: 'endpoint-1',
          status: EndpointStatus.ONLINE,
          credentialRevokedAt: null,
        }),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };
    prisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) => callback(prisma),
    );
    service = new EnrollmentTokensService(prisma as PrismaService);
  });

  it('recovers the original enrollment result without consuming the token twice', async () => {
    const request = {
      operationId,
      enrollmentToken: rawToken,
      hostname: 'WIN-01',
      operatingSystem: OperatingSystem.WINDOWS,
    };

    const initial = await service.enrollEndpoint(request);
    const recovered = await service.enrollEndpoint(request);

    expect(recovered).toEqual(initial);
    expect(prisma.endpoint.create).toHaveBeenCalledTimes(1);
    expect(prisma.enrollmentToken.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'ENDPOINT_ENROLLMENT_RECOVERED',
        }),
      }),
    );
  });

  it('does not disclose a stored enrollment secret to a different token', async () => {
    await service.enrollEndpoint({
      operationId,
      enrollmentToken: rawToken,
      hostname: 'WIN-01',
      operatingSystem: OperatingSystem.WINDOWS,
    });

    await expect(
      service.enrollEndpoint({
        operationId,
        enrollmentToken: `vorq_enroll_${'b'.repeat(64)}`,
        hostname: 'WIN-01',
        operatingSystem: OperatingSystem.WINDOWS,
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.endpoint.create).toHaveBeenCalledTimes(1);
  });

  it('normalizes identifiers before persisting a newly enrolled endpoint', async () => {
    await service.enrollEndpoint({
      operationId,
      enrollmentToken: rawToken,
      hostname: 'WIN-01',
      operatingSystem: OperatingSystem.WINDOWS,
      macAddress: 'AA-BB-CC-DD-EE-FF',
      serialNumber: '  ab-123  ',
    });

    expect(prisma.endpoint.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          macAddress: 'aa:bb:cc:dd:ee:ff',
          serialNumber: 'AB-123',
        }),
      }),
    );
  });
});
