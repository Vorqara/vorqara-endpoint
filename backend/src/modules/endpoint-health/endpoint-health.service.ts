import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EndpointStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { HealthIntelligenceService } from '../health-intelligence/health-intelligence.service';

@Injectable()
export class EndpointHealthService {
  private readonly healthIntelligence: HealthIntelligenceService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() healthIntelligenceService?: HealthIntelligenceService,
  ) {
    this.healthIntelligence =
      healthIntelligenceService ?? new HealthIntelligenceService();
  }

  async upsertHealth(
    endpointId: string,
    organizationId: string,
    data: {
      cpuUsage: number;
      memoryUsage: number;
      diskUsage: number;
      uptimeSeconds: bigint | number;

      defenderEnabled?: boolean;
      firewallEnabled?: boolean;
      bitLockerEnabled?: boolean;
      secureBootEnabled?: boolean;
      tpmEnabled?: boolean;

      agentRunning: boolean;
      networkConnected?: boolean | null;
      pendingRestart?: boolean | null;
    },
  ) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: endpointId,
        organizationId,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: { id: true },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    const intelligence = this.healthIntelligence.calculateHealth({
      cpuUsage: data.cpuUsage,
      memoryUsage: data.memoryUsage,
      diskUsage: data.diskUsage,
      uptimeSeconds: Number(data.uptimeSeconds),
      defenderEnabled: data.defenderEnabled,
      firewallEnabled: data.firewallEnabled,
      bitlockerEnabled: data.bitLockerEnabled,
      secureBootEnabled: data.secureBootEnabled,
      tpmEnabled: data.tpmEnabled,
      agentRunning: data.agentRunning,
      networkConnected: data.networkConnected ?? null,
      pendingRestart: data.pendingRestart ?? null,
    });

    const riskScore = Math.max(0, 100 - intelligence.securityScore);

    return this.prisma.endpointHealth.upsert({
      where: {
        endpointId,
      },

      create: {
        endpointId,

        cpuUsage: data.cpuUsage,
        memoryUsage: data.memoryUsage,
        diskUsage: data.diskUsage,
        uptimeSeconds: BigInt(data.uptimeSeconds),

        defenderEnabled: data.defenderEnabled,
        firewallEnabled: data.firewallEnabled,
        bitLockerEnabled: data.bitLockerEnabled,
        secureBootEnabled: data.secureBootEnabled,
        tpmEnabled: data.tpmEnabled,

        agentRunning: data.agentRunning,
        networkConnected: data.networkConnected ?? null,
        pendingRestart: data.pendingRestart ?? null,

        healthScore: intelligence.healthScore,
        securityScore: intelligence.securityScore,
        riskScore,

        lastCollected: new Date(),
      },

      update: {
        cpuUsage: data.cpuUsage,
        memoryUsage: data.memoryUsage,
        diskUsage: data.diskUsage,
        uptimeSeconds: BigInt(data.uptimeSeconds),

        defenderEnabled: data.defenderEnabled,
        firewallEnabled: data.firewallEnabled,
        bitLockerEnabled: data.bitLockerEnabled,
        secureBootEnabled: data.secureBootEnabled,
        tpmEnabled: data.tpmEnabled,

        agentRunning: data.agentRunning,
        networkConnected: data.networkConnected ?? null,
        pendingRestart: data.pendingRestart ?? null,

        healthScore: intelligence.healthScore,
        securityScore: intelligence.securityScore,
        riskScore,

        lastCollected: new Date(),
      },
    });
  }

  async getHealth(endpointId: string, organizationId: string) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: { id: endpointId, organizationId },
      select: { id: true },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint health record not found.');
    }

    const health = await this.prisma.endpointHealth.findUnique({
      where: {
        endpointId,
      },
    });

    if (!health) {
      throw new NotFoundException('Endpoint health record not found.');
    }

    return health;
  }

  async getAllHealth(organizationId: string) {
    return this.prisma.endpointHealth.findMany({
      where: { endpoint: { organizationId } },
      orderBy: {
        lastCollected: 'desc',
      },
    });
  }
}
