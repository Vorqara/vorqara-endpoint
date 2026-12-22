import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotImplementedException,
  NotFoundException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

import { EndpointStatus, Prisma, SecurityAuditOutcome } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

import { UpdateEndpointDto } from './dto/update-endpoint.dto';
import { HeartbeatDto } from './dto/heartbeat.dto';
import { ENDPOINT_PUBLIC_SELECT } from './endpoint-public.select';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';
import {
  endpointIdentifierConflict,
  isEndpointIdentifierConflict,
  normalizeMacAddress,
  normalizeSerialNumber,
} from '../../common/endpoint-identifiers';

@Injectable()
export class EndpointsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EndpointsService.name);
  private offlineSweepTimer?: NodeJS.Timeout;
  private readonly offlineAfterMs = 5 * 60 * 1000;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.markStaleEndpointsOffline().catch((error: unknown) => {
      this.logger.error(
        `Initial stale endpoint sweep failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    });
    this.offlineSweepTimer = setInterval(() => {
      void this.markStaleEndpointsOffline().catch((error: unknown) => {
        this.logger.error(
          `Stale endpoint sweep failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
    }, 30_000);
    this.offlineSweepTimer.unref();
  }

  onModuleDestroy() {
    if (this.offlineSweepTimer) clearInterval(this.offlineSweepTimer);
  }

  async markStaleEndpointsOffline(now = new Date()) {
    const cutoff = new Date(now.getTime() - this.offlineAfterMs);
    return this.prisma.endpoint.updateMany({
      where: {
        connectivityStatus: 'ONLINE',
        status: { not: EndpointStatus.RETIRED },
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: cutoff } }],
      },
      data: { connectivityStatus: 'OFFLINE' },
    });
  }

  async findAll(organizationId: string) {
    return this.prisma.endpoint.findMany({
      where: { organizationId },
      select: ENDPOINT_PUBLIC_SELECT,
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(id: string, organizationId: string) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: { id, organizationId },
      select: ENDPOINT_PUBLIC_SELECT,
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    return endpoint;
  }

  async update(
    id: string,
    dto: UpdateEndpointDto,
    organizationId: string,
    actorId: string,
  ) {
    if (Object.prototype.hasOwnProperty.call(dto, 'status')) {
      throw new BadRequestException(
        'Endpoint lifecycle status cannot be changed through general updates.',
      );
    }

    const data: Prisma.EndpointUpdateInput = {
      ...dto,
      ...(dto.serialNumber !== undefined
        ? { serialNumber: normalizeSerialNumber(dto.serialNumber) }
        : {}),
      ...(dto.macAddress !== undefined
        ? { macAddress: normalizeMacAddress(dto.macAddress) }
        : {}),
    };

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertEndpointInOrganization(tx, id, organizationId);
        const endpoint = await tx.endpoint.update({
          where: { id },
          data,
          select: ENDPOINT_PUBLIC_SELECT,
        });
        await recordSecurityAuditEvent(tx, {
          organizationId,
          actorId,
          actorType: 'USER',
          eventType: 'ENDPOINT_UPDATED',
          targetType: 'ENDPOINT',
          targetId: id,
          outcome: SecurityAuditOutcome.SUCCESS,
          details: { fields: Object.keys(dto) },
        });
        return endpoint;
      });
    } catch (error) {
      if (isEndpointIdentifierConflict(error)) {
        throw endpointIdentifierConflict();
      }

      throw error;
    }
  }

  async remove(id: string, organizationId: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertEndpointInOrganization(tx, id, organizationId);
      const endpoint = await tx.endpoint.delete({
        where: { id },
        select: ENDPOINT_PUBLIC_SELECT,
      });
      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId,
        actorType: 'USER',
        eventType: 'ENDPOINT_DELETED',
        targetType: 'ENDPOINT',
        targetId: id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });
      return endpoint;
    });
  }

  async heartbeat(id: string, organizationId: string, dto: HeartbeatDto) {
    const updated = await this.prisma.endpoint.updateMany({
      where: {
        id,
        organizationId,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      data: {
        ipAddress: dto.ipAddress,
        agentVersion: dto.agentVersion,
        username: dto.username,
        connectivityStatus: 'ONLINE',
        lastSeenAt: new Date(),
      },
    });

    if (updated.count !== 1) {
      throw new NotFoundException('Endpoint not found.');
    }

    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id,
        organizationId,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: ENDPOINT_PUBLIC_SELECT,
    });
    if (!endpoint) throw new NotFoundException('Endpoint not found.');
    return endpoint;
  }

  async isolate(
    id: string,
    organizationId: string,
    actorId: string,
  ): Promise<never> {
    return this.rejectUnsupportedNetworkAction(
      id,
      organizationId,
      actorId,
      'isolate',
    );
  }

  async restore(
    id: string,
    organizationId: string,
    actorId: string,
  ): Promise<never> {
    return this.rejectUnsupportedNetworkAction(
      id,
      organizationId,
      actorId,
      'restore',
    );
  }

  async revokeCredentials(id: string, organizationId: string, actorId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await this.findEndpointInOrganization(
        tx,
        id,
        organizationId,
      );

      if (
        current.status === EndpointStatus.RETIRED ||
        current.credentialRevokedAt !== null
      ) {
        await recordSecurityAuditEvent(tx, {
          organizationId,
          actorId,
          actorType: 'USER',
          eventType: 'ENDPOINT_CREDENTIALS_REVOKE_REJECTED',
          targetType: 'ENDPOINT',
          targetId: id,
          outcome: SecurityAuditOutcome.FAILURE,
          details: { reason: 'ENDPOINT_ALREADY_RETIRED_OR_REVOKED' },
        });
        return { kind: 'already-retired' as const };
      }

      const revokedAt = new Date();
      const update = await tx.endpoint.updateMany({
        where: {
          id,
          organizationId,
          status: current.status,
          credentialRevokedAt: null,
        },
        data: {
          credentialRevokedAt: revokedAt,
          status: EndpointStatus.RETIRED,
        },
      });

      if (update.count !== 1) {
        await recordSecurityAuditEvent(tx, {
          organizationId,
          actorId,
          actorType: 'USER',
          eventType: 'ENDPOINT_CREDENTIALS_REVOKE_REJECTED',
          targetType: 'ENDPOINT',
          targetId: id,
          outcome: SecurityAuditOutcome.FAILURE,
          details: { reason: 'ENDPOINT_STATE_CHANGED' },
        });
        return { kind: 'state-changed' as const };
      }

      const endpoint = await tx.endpoint.findFirst({
        where: { id, organizationId },
        select: ENDPOINT_PUBLIC_SELECT,
      });

      if (!endpoint) {
        throw new NotFoundException('Endpoint not found.');
      }

      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId,
        actorType: 'USER',
        eventType: 'ENDPOINT_CREDENTIALS_REVOKED',
        targetType: 'ENDPOINT',
        targetId: id,
        outcome: SecurityAuditOutcome.SUCCESS,
        details: {
          fromStatus: current.status,
          toStatus: EndpointStatus.RETIRED,
        },
      });
      return { kind: 'retired' as const, endpoint };
    });

    if (result.kind !== 'retired') {
      throw new ConflictException(
        'Endpoint is already retired or its lifecycle state changed.',
      );
    }

    return result.endpoint;
  }

  // ----------------------------------------
  // Dashboard Summary
  // ----------------------------------------

  async dashboardSummary(organizationId: string) {
    const orgFilter = { organizationId };

    const totalEndpoints = await this.prisma.endpoint.count({
      where: orgFilter,
    });

    const onlineEndpoints = await this.prisma.endpoint.count({
      where: {
        ...orgFilter,
        connectivityStatus: 'ONLINE',
      },
    });

    const offlineEndpoints = await this.prisma.endpoint.count({
      where: {
        ...orgFilter,
        connectivityStatus: 'OFFLINE',
      },
    });

    const isolatedEndpoints = await this.prisma.endpoint.count({
      where: {
        ...orgFilter,
        status: EndpointStatus.ISOLATED,
      },
    });

    const quarantinedEndpoints = await this.prisma.endpoint.count({
      where: {
        ...orgFilter,
        status: EndpointStatus.QUARANTINED,
      },
    });

    const retiredEndpoints = await this.prisma.endpoint.count({
      where: {
        ...orgFilter,
        status: EndpointStatus.RETIRED,
      },
    });

    return {
      totalEndpoints,
      onlineEndpoints,
      offlineEndpoints,
      isolatedEndpoints,
      quarantinedEndpoints,
      retiredEndpoints,
    };
  }

  private async assertEndpointInOrganization(
    transaction: Prisma.TransactionClient,
    id: string,
    organizationId: string,
  ) {
    const endpoint = await transaction.endpoint.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }
  }

  private async findEndpointInOrganization(
    transaction: Prisma.TransactionClient,
    id: string,
    organizationId: string,
  ) {
    const endpoint = await transaction.endpoint.findFirst({
      where: { id, organizationId },
      select: {
        id: true,
        status: true,
        credentialRevokedAt: true,
      },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    return endpoint;
  }

  private async rejectUnsupportedNetworkAction(
    id: string,
    organizationId: string,
    actorId: string,
    action: 'isolate' | 'restore',
  ): Promise<never> {
    const result = await this.prisma.$transaction(async (tx) => {
      const endpoint = await this.findEndpointInOrganization(
        tx,
        id,
        organizationId,
      );
      const retired =
        endpoint.status === EndpointStatus.RETIRED ||
        endpoint.credentialRevokedAt !== null;

      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId,
        actorType: 'USER',
        eventType: retired
          ? `ENDPOINT_${action.toUpperCase()}_REJECTED`
          : `ENDPOINT_${action.toUpperCase()}_UNSUPPORTED`,
        targetType: 'ENDPOINT',
        targetId: id,
        outcome: SecurityAuditOutcome.FAILURE,
        details: {
          reason: retired
            ? 'ENDPOINT_RETIRED_OR_REVOKED'
            : 'AGENT_NETWORK_ENFORCEMENT_UNSUPPORTED',
          statusUnchanged: true,
        },
      });

      return retired ? 'retired' : 'unsupported';
    });

    if (result === 'retired') {
      throw new ConflictException(
        'Retired or revoked endpoints cannot perform lifecycle actions.',
      );
    }

    throw new NotImplementedException(
      `Endpoint ${action} is unsupported: agent-side network enforcement is not implemented.`,
    );
  }
}
