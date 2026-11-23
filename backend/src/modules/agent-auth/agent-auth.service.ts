import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { EndpointStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { AgentLoginDto } from './dto/agent-login.dto';

@Injectable()
export class AgentAuthService {
  private readonly logger = new Logger(AgentAuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async login(dto: AgentLoginDto) {
    // Mode A: Per-Device Secret Authentication (Primary & Recommended)
    if (dto.endpointId && dto.deviceSecret) {
      const endpoint = await this.prisma.endpoint.findUnique({
        where: { id: dto.endpointId },
      });

      if (!endpoint) {
        throw new UnauthorizedException('Endpoint not registered.');
      }

      if (
        endpoint.status === EndpointStatus.RETIRED ||
        endpoint.credentialRevokedAt
      ) {
        this.logger.warn(`Rejected login attempt for revoked endpoint: ${dto.endpointId}`);
        throw new UnauthorizedException('Endpoint credentials revoked.');
      }

      if (!endpoint.deviceSecretHash) {
        throw new UnauthorizedException('Device credential not configured. Re-enrollment required.');
      }

      const isValid = await bcrypt.compare(dto.deviceSecret, endpoint.deviceSecretHash);
      if (!isValid) {
        this.logger.warn(`Invalid device secret for endpoint: ${dto.endpointId}`);
        throw new UnauthorizedException('Invalid device credentials.');
      }

      // Update last seen
      await this.prisma.endpoint.update({
        where: { id: endpoint.id },
        data: {
          lastSeenAt: new Date(),
          status:
            endpoint.status === EndpointStatus.OFFLINE
              ? EndpointStatus.ONLINE
              : endpoint.status,
        },
      });

      const payload = {
        sub: endpoint.id,
        organizationId: endpoint.organizationId,
        type: 'agent',
        hostname: endpoint.hostname,
        operatingSystem: endpoint.operatingSystem,
        agentVersion: dto.agentVersion || endpoint.agentVersion,
      };

      const accessToken = await this.jwtService.signAsync(payload);

      return {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: '30d',
      };
    }

    // Mode B: Legacy Beta Transition (Deprecated Global Registration Key)
    if (dto.registrationKey) {
      const expectedRegistrationKey =
        process.env.AGENT_REGISTRATION_KEY || 'vorqara-agent-dev';

      if (dto.registrationKey !== expectedRegistrationKey) {
        throw new UnauthorizedException('Invalid registration key');
      }

      const payload = {
        type: 'agent',
        hostname: dto.hostname,
        operatingSystem: dto.operatingSystem,
        agentVersion: dto.agentVersion,
      };

      const accessToken = await this.jwtService.signAsync(payload);

      return {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: '30d',
      };
    }

    throw new UnauthorizedException(
      'Authentication credentials required: provide endpointId + deviceSecret (or legacy registrationKey).',
    );
  }

  async rotateSecret(endpointId: string, currentDeviceSecret: string) {
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: endpointId },
    });

    if (!endpoint) {
      throw new UnauthorizedException('Endpoint not registered.');
    }

    if (
      endpoint.status === EndpointStatus.RETIRED ||
      endpoint.credentialRevokedAt
    ) {
      throw new UnauthorizedException('Endpoint credentials revoked.');
    }

    if (!endpoint.deviceSecretHash) {
      throw new UnauthorizedException('Device credential not configured.');
    }

    const isValid = await bcrypt.compare(currentDeviceSecret, endpoint.deviceSecretHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid current device credentials.');
    }

    const newRawSecret = `vorq_devsec_${crypto.randomBytes(32).toString('hex')}`;
    const newHash = await bcrypt.hash(newRawSecret, 12);

    await this.prisma.endpoint.update({
      where: { id: endpoint.id },
      data: {
        deviceSecretHash: newHash,
        credentialIssuedAt: new Date(),
      },
    });

    this.logger.log(`Device secret rotated successfully for endpoint: ${endpointId}`);

    return {
      endpointId: endpoint.id,
      deviceSecret: newRawSecret, // RETURNED ONLY ONCE
    };
  }
}
