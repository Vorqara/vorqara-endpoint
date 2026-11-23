import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  EndpointStatus,
  Prisma,
} from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

import { CreateEndpointDto } from './dto/create-endpoint.dto';
import { UpdateEndpointDto } from './dto/update-endpoint.dto';
import { HeartbeatDto } from './dto/heartbeat.dto';

const DEFAULT_BETA_ORG_ID = '00000000-0000-0000-0000-000000000001';

@Injectable()
export class EndpointsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async register(dto: CreateEndpointDto, organizationId?: string) {
    return this.prisma.endpoint.create({
      data: {
        hostname: dto.hostname,
        deviceName: dto.deviceName,
        operatingSystem: dto.operatingSystem,
        osVersion: dto.osVersion,
        agentVersion: dto.agentVersion,
        serialNumber: dto.serialNumber,
        ipAddress: dto.ipAddress,
        macAddress: dto.macAddress,
        username: dto.username,
        organizationId: organizationId || DEFAULT_BETA_ORG_ID,
        status:
          dto.status ?? EndpointStatus.ONLINE,
        lastSeenAt: new Date(),
      },
    });
  }

  async findAll(organizationId?: string) {
    const where: Prisma.EndpointWhereInput = {};
    if (organizationId) {
      where.organizationId = organizationId;
    }

    return this.prisma.endpoint.findMany({
      where,
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(id: string, organizationId?: string) {
    const where: Prisma.EndpointWhereInput = { id };
    if (organizationId) {
      where.organizationId = organizationId;
    }

    const endpoint = await this.prisma.endpoint.findFirst({
      where,
    });

    if (!endpoint) {
      throw new NotFoundException(
        'Endpoint not found.',
      );
    }

    return endpoint;
  }

  async update(
    id: string,
    dto: UpdateEndpointDto,
    organizationId?: string,
  ) {
    await this.findOne(id, organizationId);

    return this.prisma.endpoint.update({
      where: {
        id,
      },
      data: dto as Prisma.EndpointUpdateInput,
    });
  }

  async remove(id: string, organizationId?: string) {
    await this.findOne(id, organizationId);

    return this.prisma.endpoint.delete({
      where: {
        id,
      },
    });
  }

  async heartbeat(
    id: string,
    dto: HeartbeatDto,
  ) {
    await this.findOne(id);

    return this.prisma.endpoint.update({
      where: {
        id,
      },
      data: {
        ipAddress: dto.ipAddress,
        agentVersion: dto.agentVersion,
        username: dto.username,
        status: EndpointStatus.ONLINE,
        lastSeenAt: new Date(),
      },
    });
  }

  async isolate(id: string, organizationId?: string) {
    await this.findOne(id, organizationId);

    return this.prisma.endpoint.update({
      where: {
        id,
      },
      data: {
        status: EndpointStatus.ISOLATED,
      },
    });
  }

  async restore(id: string, organizationId?: string) {
    await this.findOne(id, organizationId);

    return this.prisma.endpoint.update({
      where: {
        id,
      },
      data: {
        status: EndpointStatus.ONLINE,
      },
    });
  }

  async revokeCredentials(id: string, organizationId?: string) {
    await this.findOne(id, organizationId);

    return this.prisma.endpoint.update({
      where: {
        id,
      },
      data: {
        credentialRevokedAt: new Date(),
        status: EndpointStatus.RETIRED,
      },
    });
  }

  // ----------------------------------------
  // Dashboard Summary
  // ----------------------------------------

  async dashboardSummary(organizationId?: string) {
    const orgFilter = organizationId ? { organizationId } : {};

    const totalEndpoints =
      await this.prisma.endpoint.count({ where: orgFilter });

    const onlineEndpoints =
      await this.prisma.endpoint.count({
        where: {
          ...orgFilter,
          status: EndpointStatus.ONLINE,
        },
      });

    const offlineEndpoints =
      await this.prisma.endpoint.count({
        where: {
          ...orgFilter,
          status: EndpointStatus.OFFLINE,
        },
      });

    const isolatedEndpoints =
      await this.prisma.endpoint.count({
        where: {
          ...orgFilter,
          status: EndpointStatus.ISOLATED,
        },
      });

    const quarantinedEndpoints =
      await this.prisma.endpoint.count({
        where: {
          ...orgFilter,
          status: EndpointStatus.QUARANTINED,
        },
      });

    const retiredEndpoints =
      await this.prisma.endpoint.count({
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
}
