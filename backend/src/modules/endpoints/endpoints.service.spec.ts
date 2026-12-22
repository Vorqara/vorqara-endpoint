import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotImplementedException,
  NotFoundException,
} from '@nestjs/common';
import { EndpointStatus, OperatingSystem } from '@prisma/client';
import { EndpointsService } from './endpoints.service';
import { PrismaService } from '../../database/prisma.service';
import { UpdateEndpointDto } from './dto/update-endpoint.dto';

describe('EndpointsService', () => {
  let service: EndpointsService;
  let prisma: {
    $transaction: jest.Mock;
    endpoint: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
      count: jest.Mock;
    };
    securityAuditEvent: {
      create: jest.Mock;
    };
  };

  const sampleEndpoint = {
    id: 'ep-uuid-1',
    organizationId: 'org-alpha',
    hostname: 'WIN-DESKTOP-1',
    operatingSystem: OperatingSystem.WINDOWS,
    status: EndpointStatus.ONLINE,
    credentialRevokedAt: null,
    connectivityStatus: 'ONLINE',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      endpoint: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        delete: jest.fn(),
        count: jest.fn(),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };
    prisma.$transaction = jest.fn().mockImplementation(async (callback) =>
      callback({
        endpoint: prisma.endpoint,
        securityAuditEvent: prisma.securityAuditEvent,
      }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EndpointsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<EndpointsService>(EndpointsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findAll requires and applies an organization filter', async () => {
    prisma.endpoint.findMany.mockResolvedValue([sampleEndpoint]);

    const result = await service.findAll('org-alpha');

    expect(result).toHaveLength(1);
    expect(prisma.endpoint.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-alpha' },
        select: expect.not.objectContaining({ deviceSecretHash: true }),
      }),
    );
  });

  it('marks endpoints offline after five minutes without a heartbeat without changing lifecycle status', async () => {
    const now = new Date('2026-12-22T12:00:00.000Z');

    await service.markStaleEndpointsOffline(now);

    expect(prisma.endpoint.updateMany).toHaveBeenCalledWith({
      where: {
        connectivityStatus: 'ONLINE',
        status: { not: EndpointStatus.RETIRED },
        OR: [
          { lastSeenAt: null },
          { lastSeenAt: { lt: new Date('2026-12-22T11:55:00.000Z') } },
        ],
      },
      data: { connectivityStatus: 'OFFLINE' },
    });
  });

  it('heartbeat updates connectivity without changing the administrative status', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(sampleEndpoint);
    prisma.endpoint.updateMany.mockResolvedValue({ count: 1 });
    prisma.endpoint.findFirst.mockResolvedValue({
      ...sampleEndpoint,
      connectivityStatus: 'ONLINE',
    });

    const result = await service.heartbeat(
      'ep-uuid-1',
      sampleEndpoint.organizationId,
      {
        ipAddress: '192.168.1.50',
      },
    );

    expect(result.status).toBe(EndpointStatus.ONLINE);
    expect(prisma.endpoint.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'ep-uuid-1',
          organizationId: sampleEndpoint.organizationId,
          credentialRevokedAt: null,
        }),
      }),
    );
    expect(prisma.endpoint.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { not: EndpointStatus.RETIRED },
        }),
        data: expect.objectContaining({
          connectivityStatus: 'ONLINE',
        }),
      }),
    );
    expect(prisma.endpoint.updateMany.mock.calls[0][0].data).not.toHaveProperty(
      'status',
    );
  });

  it.each([EndpointStatus.ISOLATED, EndpointStatus.QUARANTINED])(
    'heartbeat does not clear %s lifecycle state',
    async (status) => {
      prisma.endpoint.findFirst.mockResolvedValue({
        ...sampleEndpoint,
        status,
        connectivityStatus: 'OFFLINE',
      });

      const result = await service.heartbeat(
        'ep-uuid-1',
        sampleEndpoint.organizationId,
        { ipAddress: '192.168.1.50' },
      );

      expect(result.status).toBe(status);
      expect(
        prisma.endpoint.updateMany.mock.calls[0][0].data.status,
      ).toBeUndefined();
    },
  );

  it('rejects heartbeat after retirement', async () => {
    prisma.endpoint.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.heartbeat('ep-uuid-1', sampleEndpoint.organizationId, {
        ipAddress: '192.168.1.50',
      }),
    ).rejects.toThrow('Endpoint not found.');
  });

  it.each(['isolate', 'restore'] as const)(
    '%s is audited as unsupported and does not change endpoint status',
    async (action) => {
      prisma.endpoint.findFirst.mockResolvedValue(sampleEndpoint);

      await expect(
        service[action]('ep-uuid-1', sampleEndpoint.organizationId, 'admin-1'),
      ).rejects.toThrow(NotImplementedException);

      expect(prisma.endpoint.update).not.toHaveBeenCalled();
      expect(prisma.endpoint.updateMany).not.toHaveBeenCalled();
      expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizationId: sampleEndpoint.organizationId,
          actorId: 'admin-1',
          eventType: `ENDPOINT_${action.toUpperCase()}_UNSUPPORTED`,
          targetId: 'ep-uuid-1',
          outcome: 'FAILURE',
          details: expect.objectContaining({
            reason: 'AGENT_NETWORK_ENFORCEMENT_UNSUPPORTED',
            statusUnchanged: true,
          }),
        }),
      });
    },
  );

  it('rejects unsupported lifecycle actions for retired endpoints', async () => {
    prisma.endpoint.findFirst.mockResolvedValue({
      ...sampleEndpoint,
      status: EndpointStatus.RETIRED,
      credentialRevokedAt: new Date(),
    });

    await expect(
      service.isolate('ep-uuid-1', sampleEndpoint.organizationId, 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'ENDPOINT_ISOLATE_REJECTED',
        outcome: 'FAILURE',
      }),
    });
    expect(prisma.endpoint.update).not.toHaveBeenCalled();
  });

  it('rejects endpoint status through the general update service', async () => {
    const dto = Object.assign(new UpdateEndpointDto(), {
      status: EndpointStatus.RETIRED,
    });

    await expect(
      service.update(
        'ep-uuid-1',
        dto,
        sampleEndpoint.organizationId,
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.endpoint.update).not.toHaveBeenCalled();
  });

  it('normalizes endpoint identifiers before updating', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(sampleEndpoint);
    prisma.endpoint.update.mockResolvedValue(sampleEndpoint);
    const dto = Object.assign(new UpdateEndpointDto(), {
      serialNumber: '  ab-123  ',
      macAddress: 'AA-BB-CC-DD-EE-FF',
    });

    await service.update(
      'ep-uuid-1',
      dto,
      sampleEndpoint.organizationId,
      'admin-1',
    );

    expect(prisma.endpoint.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          serialNumber: 'AB-123',
          macAddress: 'aa:bb:cc:dd:ee:ff',
        },
      }),
    );
  });

  it('rejects lifecycle actions when endpoint ownership does not match', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(null);

    await expect(
      service.restore('ep-uuid-1', 'other-org', 'admin-1'),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.securityAuditEvent.create).not.toHaveBeenCalled();
    expect(prisma.endpoint.update).not.toHaveBeenCalled();
  });

  it('retires an endpoint only by atomically revoking its credentials', async () => {
    const revokedAt = new Date();
    prisma.endpoint.findFirst
      .mockResolvedValueOnce({
        ...sampleEndpoint,
        credentialRevokedAt: null,
      })
      .mockResolvedValueOnce({
        ...sampleEndpoint,
        status: EndpointStatus.RETIRED,
        credentialRevokedAt: revokedAt,
      });
    prisma.endpoint.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.revokeCredentials(
      'ep-uuid-1',
      sampleEndpoint.organizationId,
      'admin-1',
    );

    expect(result.status).toBe(EndpointStatus.RETIRED);
    expect(prisma.endpoint.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'ep-uuid-1',
          organizationId: sampleEndpoint.organizationId,
          status: EndpointStatus.ONLINE,
          credentialRevokedAt: null,
        }),
        data: expect.objectContaining({
          status: EndpointStatus.RETIRED,
          credentialRevokedAt: expect.any(Date),
        }),
      }),
    );
    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'ENDPOINT_CREDENTIALS_REVOKED',
        outcome: 'SUCCESS',
        details: {
          fromStatus: EndpointStatus.ONLINE,
          toStatus: EndpointStatus.RETIRED,
        },
      }),
    });
  });

  it('rejects duplicate credential revocation without changing state', async () => {
    prisma.endpoint.findFirst.mockResolvedValue({
      ...sampleEndpoint,
      status: EndpointStatus.RETIRED,
      credentialRevokedAt: new Date(),
    });

    await expect(
      service.revokeCredentials(
        'ep-uuid-1',
        sampleEndpoint.organizationId,
        'admin-1',
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.endpoint.updateMany).not.toHaveBeenCalled();
    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'ENDPOINT_CREDENTIALS_REVOKE_REJECTED',
        outcome: 'FAILURE',
      }),
    });
  });

  it('does not swallow audit persistence failures during credential revocation', async () => {
    prisma.endpoint.findFirst
      .mockResolvedValueOnce({ ...sampleEndpoint, credentialRevokedAt: null })
      .mockResolvedValueOnce({
        ...sampleEndpoint,
        status: EndpointStatus.RETIRED,
        credentialRevokedAt: new Date(),
      });
    prisma.securityAuditEvent.create.mockRejectedValue(
      new Error('Audit persistence unavailable'),
    );

    await expect(
      service.revokeCredentials(
        'ep-uuid-1',
        sampleEndpoint.organizationId,
        'admin-1',
      ),
    ).rejects.toThrow('Audit persistence unavailable');
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
