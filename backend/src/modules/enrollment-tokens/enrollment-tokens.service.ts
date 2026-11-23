import {
  Injectable,
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { EndpointStatus, OperatingSystem } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { CreateEnrollmentTokenDto } from './dto/create-enrollment-token.dto';
import { EnrollEndpointDto } from './dto/enroll-endpoint.dto';

@Injectable()
export class EnrollmentTokensService {
  private readonly logger = new Logger(EnrollmentTokensService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Generates a cryptographically secure enrollment token for an organization.
   * The raw token is returned once and NEVER stored in plaintext.
   */
  async createToken(
    organizationId: string,
    dto: CreateEnrollmentTokenDto,
    userId?: string,
  ) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    // 256 bits of CSPRNG entropy
    const entropy = crypto.randomBytes(32).toString('hex');
    const rawToken = `vorq_enroll_${entropy}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const expiresInDays = dto.expiresInDays && dto.expiresInDays > 0 ? dto.expiresInDays : 14;
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

    const tokenRecord = await this.prisma.enrollmentToken.create({
      data: {
        organizationId,
        name: dto.name,
        tokenHash,
        maxUses: dto.maxUses && dto.maxUses > 0 ? dto.maxUses : 1,
        usedCount: 0,
        isActive: true,
        expiresAt,
        createdBy: userId,
      },
    });

    this.logger.log(
      `Enrollment token '${tokenRecord.name}' created for organization ${organizationId}`,
    );

    return {
      id: tokenRecord.id,
      organizationId,
      name: tokenRecord.name,
      rawToken, // RETURNED ONLY ONCE
      maxUses: tokenRecord.maxUses,
      usedCount: tokenRecord.usedCount,
      expiresAt: tokenRecord.expiresAt,
      createdAt: tokenRecord.createdAt,
    };
  }

  /**
   * Lists enrollment tokens for an organization (omits tokenHash and rawToken).
   */
  async listTokens(organizationId: string) {
    const tokens = await this.prisma.enrollmentToken.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        organizationId: true,
        name: true,
        maxUses: true,
        usedCount: true,
        isActive: true,
        expiresAt: true,
        revokedAt: true,
        createdBy: true,
        createdAt: true,
      },
    });

    return tokens;
  }

  /**
   * Revokes an enrollment token immediately.
   */
  async revokeToken(organizationId: string, tokenId: string) {
    const token = await this.prisma.enrollmentToken.findFirst({
      where: { id: tokenId, organizationId },
    });

    if (!token) {
      throw new NotFoundException('Enrollment token not found.');
    }

    const updated = await this.prisma.enrollmentToken.update({
      where: { id: tokenId },
      data: {
        isActive: false,
        revokedAt: new Date(),
      },
    });

    this.logger.warn(`Enrollment token ${tokenId} revoked for organization ${organizationId}`);

    return {
      id: updated.id,
      isActive: false,
      revokedAt: updated.revokedAt,
    };
  }

  /**
   * Enrolls an endpoint device using a raw enrollment token.
   * Atomically decrements/verifies usage, generates unique per-device credentials,
   * binds endpoint strictly to the token's organization, and returns the raw deviceSecret once.
   */
  async enrollEndpoint(dto: EnrollEndpointDto) {
    if (!dto.enrollmentToken || !dto.enrollmentToken.startsWith('vorq_enroll_')) {
      throw new UnauthorizedException('Invalid enrollment token format.');
    }

    const tokenHash = crypto
      .createHash('sha256')
      .update(dto.enrollmentToken)
      .digest('hex');

    // Atomic transaction: verify token, update usage atomically, create endpoint
    const result = await this.prisma.$transaction(async (tx) => {
      const token = await tx.enrollmentToken.findFirst({
        where: {
          tokenHash,
          isActive: true,
          expiresAt: {
            gt: new Date(),
          },
        },
      });

      if (!token || token.usedCount >= token.maxUses) {
        throw new ConflictException(
          'Enrollment token expired, revoked, or maximum uses exceeded.',
        );
      }

      const willExhaustToken = (token.usedCount + 1) >= token.maxUses;

      // Atomic conditional update: only increment if usedCount < maxUses
      const updateResult = await tx.enrollmentToken.updateMany({
        where: {
          id: token.id,
          isActive: true,
          usedCount: {
            lt: token.maxUses,
          },
          expiresAt: {
            gt: new Date(),
          },
        },
        data: {
          usedCount: {
            increment: 1,
          },
          ...(willExhaustToken ? { isActive: false } : {}),
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException(
          'Enrollment token expired, revoked, or maximum uses exceeded.',
        );
      }

      // Generate unique per-device secret (256-bit CSPRNG)
      const rawDeviceSecret = `vorq_devsec_${crypto.randomBytes(32).toString('hex')}`;
      const deviceSecretHash = await bcrypt.hash(rawDeviceSecret, 12);

      const endpoint = await tx.endpoint.create({
        data: {
          organizationId: token.organizationId,
          hostname: dto.hostname,
          operatingSystem: dto.operatingSystem || OperatingSystem.WINDOWS,
          osVersion: dto.osVersion,
          agentVersion: dto.agentVersion,
          macAddress: dto.macAddress,
          serialNumber: dto.serialNumber,
          username: dto.username,
          status: EndpointStatus.ONLINE,
          lastSeenAt: new Date(),
          deviceSecretHash,
          credentialIssuedAt: new Date(),
        },
      });

      return {
        endpointId: endpoint.id,
        organizationId: token.organizationId,
        deviceSecret: rawDeviceSecret, // RETURNED ONLY ONCE
      };
    });

    this.logger.log(
      `Endpoint '${dto.hostname}' enrolled successfully with ID ${result.endpointId} in org ${result.organizationId}`,
    );

    return result;
  }
}
