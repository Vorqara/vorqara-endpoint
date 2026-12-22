import { SecurityAuditOutcome } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import {
  recordSecurityAuditEvent,
  SecurityAuditService,
} from './security-audit.service';

describe('SecurityAuditService', () => {
  const prisma = {
    securityAuditEvent: {
      findMany: jest.fn(),
    },
  };
  let service: SecurityAuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SecurityAuditService(prisma as unknown as PrismaService);
  });

  it('scopes organization event queries and applies the requested limit', async () => {
    prisma.securityAuditEvent.findMany.mockResolvedValue([]);

    await service.listOrganizationEvents('org-1', 25);

    expect(prisma.securityAuditEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-1' },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    );
  });

  it('does not swallow failures writing audit records in a transaction', async () => {
    const persistenceError = new Error('Audit persistence unavailable');
    const transaction = {
      securityAuditEvent: {
        create: jest.fn().mockRejectedValue(persistenceError),
      },
    };

    await expect(
      recordSecurityAuditEvent(transaction as any, {
        organizationId: 'org-1',
        actorId: 'admin-1',
        actorType: 'USER',
        eventType: 'ENDPOINT_CREDENTIALS_REVOKED',
        targetType: 'ENDPOINT',
        targetId: 'endpoint-1',
        outcome: SecurityAuditOutcome.SUCCESS,
      }),
    ).rejects.toBe(persistenceError);
  });
});
