import { NotFoundException } from '@nestjs/common';
import { EndpointStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EndpointHealthService } from './endpoint-health.service';

describe('EndpointHealthService lifecycle boundaries', () => {
  let service: EndpointHealthService;
  let prisma: any;
  const health = {
    cpuUsage: 10,
    memoryUsage: 20,
    diskUsage: 30,
    uptimeSeconds: 100,
    defenderEnabled: true,
    firewallEnabled: true,
    bitLockerEnabled: false,
    secureBootEnabled: true,
    tpmEnabled: true,
    agentRunning: true,
    networkConnected: true,
    pendingRestart: false,
  };

  beforeEach(() => {
    prisma = {
      endpoint: { findFirst: jest.fn(), update: jest.fn() },
      endpointHealth: { upsert: jest.fn().mockResolvedValue({ id: 'health-1' }) },
    };
    service = new EndpointHealthService(prisma as PrismaService);
  });

  it('accepts telemetry for an isolated endpoint without changing lifecycle state', async () => {
    const isolatedEndpoint = {
      id: 'endpoint-1',
      status: EndpointStatus.ISOLATED,
    };
    prisma.endpoint.findFirst.mockResolvedValue(isolatedEndpoint);

    await service.upsertHealth('endpoint-1', 'org-1', health);

    expect(isolatedEndpoint.status).toBe(EndpointStatus.ISOLATED);
    expect(prisma.endpointHealth.upsert).toHaveBeenCalled();
    expect(prisma.endpoint.update).not.toHaveBeenCalled();
  });

  it('preserves unknown network and restart states as null without penalising health', async () => {
    prisma.endpoint.findFirst.mockResolvedValue({
      id: 'endpoint-1',
      status: EndpointStatus.ACTIVE,
    });

    await service.upsertHealth('endpoint-1', 'org-1', {
      ...health,
      bitLockerEnabled: true,
      networkConnected: null,
      pendingRestart: null,
    });

    expect(prisma.endpointHealth.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          networkConnected: null,
          pendingRestart: null,
          healthScore: 100,
          securityScore: 100,
        }),
        update: expect.objectContaining({
          networkConnected: null,
          pendingRestart: null,
          healthScore: 100,
          securityScore: 100,
        }),
      }),
    );
  });

  it('rejects health telemetry for retired endpoints', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(null);

    await expect(
      service.upsertHealth('endpoint-1', 'org-1', health),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.endpointHealth.upsert).not.toHaveBeenCalled();
  });

  it('persists computed health, security, and risk scores on create and update', async () => {
    prisma.endpoint.findFirst.mockResolvedValue({
      id: 'endpoint-1',
      status: EndpointStatus.ACTIVE,
    });

    await service.upsertHealth('endpoint-1', 'org-1', {
      ...health,
      defenderEnabled: false,
      bitLockerEnabled: false,
    });

    expect(prisma.endpointHealth.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          healthScore: 100,
          securityScore: 55,
          riskScore: 45,
        }),
        update: expect.objectContaining({
          healthScore: 100,
          securityScore: 55,
          riskScore: 45,
        }),
      }),
    );
  });
});
