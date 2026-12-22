import {
  Injectable,
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import {
  EndpointStatus,
  OperatingSystem,
  Prisma,
  SecurityAuditOutcome,
} from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import {
  endpointIdentifierConflict,
  isEndpointIdentifierConflict,
  normalizeMacAddress,
  normalizeSerialNumber,
} from '../../common/endpoint-identifiers';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';
import {
  decryptRecoverySecret,
  encryptRecoverySecret,
} from '../agent-auth/credential-recovery.crypto';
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
    // 256 bits of CSPRNG entropy
    const entropy = crypto.randomBytes(32).toString('hex');
    const rawToken = `vorq_enroll_${entropy}`;
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    const expiresInDays =
      dto.expiresInDays && dto.expiresInDays > 0 ? dto.expiresInDays : 14;
    const expiresAt = new Date(
      Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
    );

    const tokenRecord = await this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
        select: { id: true },
      });

      if (!organization) {
        throw new NotFoundException('Organization not found.');
      }

      const createdToken = await tx.enrollmentToken.create({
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
      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId: userId,
        actorType: userId ? 'USER' : 'SYSTEM',
        eventType: 'ENROLLMENT_TOKEN_CREATED',
        targetType: 'ENROLLMENT_TOKEN',
        targetId: createdToken.id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });
      return createdToken;
    });

    this.logger.log(
      `Enrollment token ${tokenRecord.id} created for organization ${organizationId}`,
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
  async revokeToken(organizationId: string, tokenId: string, actorId: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const token = await tx.enrollmentToken.findFirst({
        where: { id: tokenId, organizationId },
      });

      if (!token) {
        throw new NotFoundException('Enrollment token not found.');
      }

      const revokedToken = await tx.enrollmentToken.update({
        where: { id: tokenId },
        data: {
          isActive: false,
          revokedAt: new Date(),
        },
      });
      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId,
        actorType: 'USER',
        eventType: 'ENROLLMENT_TOKEN_REVOKED',
        targetType: 'ENROLLMENT_TOKEN',
        targetId: tokenId,
        outcome: SecurityAuditOutcome.SUCCESS,
      });
      return revokedToken;
    });

    this.logger.warn(
      `Enrollment token ${tokenId} revoked for organization ${organizationId}`,
    );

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
    if (
      !dto.enrollmentToken ||
      !dto.enrollmentToken.startsWith('vorq_enroll_')
    ) {
      throw new UnauthorizedException('Invalid enrollment token format.');
    }

    const tokenHash = crypto
      .createHash('sha256')
      .update(dto.enrollmentToken)
      .digest('hex');

    const prior = await this.recoverEnrollment(dto.operationId, tokenHash);
    if (prior) return prior;

    let result: {
      endpointId: string;
      organizationId: string;
      deviceSecret: string;
    };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const token = await tx.enrollmentToken.findFirst({
          where: { tokenHash },
        });
        if (!token) {
          throw new UnauthorizedException('Invalid enrollment token.');
        }

        const existing = await tx.enrollmentRecovery.findUnique({
          where: { operationId: dto.operationId },
        });
        if (existing) {
          if (existing.enrollmentTokenId !== token.id) {
            throw new UnauthorizedException('Enrollment operation is invalid.');
          }
          if (existing.expiresAt <= new Date()) {
            throw new ConflictException(
              'Enrollment recovery operation expired.',
            );
          }
          const endpoint = await tx.endpoint.findFirst({
            where: {
              id: existing.endpointId,
              organizationId: existing.organizationId,
              credentialRevokedAt: null,
              status: { not: EndpointStatus.RETIRED },
            },
            select: { id: true },
          });
          if (!endpoint) {
            throw new UnauthorizedException(
              'Endpoint credentials are revoked.',
            );
          }
          await recordSecurityAuditEvent(tx, {
            organizationId: existing.organizationId,
            actorId: existing.endpointId,
            actorType: 'ENDPOINT',
            eventType: 'ENDPOINT_ENROLLMENT_RECOVERED',
            targetType: 'ENDPOINT',
            targetId: existing.endpointId,
            outcome: SecurityAuditOutcome.SUCCESS,
          });
          if (!existing.deviceSecretCiphertext) {
            throw new ConflictException(
              'Enrollment recovery operation expired.',
            );
          }
          return {
            operationId: dto.operationId,
            endpointId: existing.endpointId,
            organizationId: existing.organizationId,
            deviceSecret: decryptRecoverySecret(
              existing.deviceSecretCiphertext,
            ),
          };
        }

        if (
          !token.isActive ||
          token.expiresAt <= new Date() ||
          token.usedCount >= token.maxUses
        ) {
          throw new ConflictException(
            'Enrollment token expired, revoked, or maximum uses exceeded.',
          );
        }
        const willExhaustToken = token.usedCount + 1 >= token.maxUses;
        const updateResult = await tx.enrollmentToken.updateMany({
          where: {
            id: token.id,
            isActive: true,
            usedCount: { lt: token.maxUses },
            expiresAt: { gt: new Date() },
          },
          data: {
            usedCount: { increment: 1 },
            ...(willExhaustToken ? { isActive: false } : {}),
          },
        });
        if (updateResult.count !== 1) {
          throw new ConflictException(
            'Enrollment token expired, revoked, or maximum uses exceeded.',
          );
        }

        const rawDeviceSecret = `vorq_devsec_${crypto.randomBytes(32).toString('hex')}`;
        const deviceSecretHash = await bcrypt.hash(rawDeviceSecret, 12);
        const now = new Date();
        const endpoint = await tx.endpoint.create({
          data: {
            organizationId: token.organizationId,
            hostname: dto.hostname,
            operatingSystem: dto.operatingSystem || OperatingSystem.WINDOWS,
            osVersion: dto.osVersion,
            agentVersion: dto.agentVersion,
            macAddress: normalizeMacAddress(dto.macAddress),
            serialNumber: normalizeSerialNumber(dto.serialNumber),
            username: dto.username,
            status: EndpointStatus.ONLINE,
            connectivityStatus: 'ONLINE',
            lastSeenAt: now,
            deviceSecretHash,
            credentialIssuedAt: now,
          },
        });
        await tx.enrollmentRecovery.create({
          data: {
            operationId: dto.operationId,
            enrollmentTokenId: token.id,
            endpointId: endpoint.id,
            organizationId: token.organizationId,
            deviceSecretCiphertext: encryptRecoverySecret(rawDeviceSecret),
            expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          },
        });
        await recordSecurityAuditEvent(tx, {
          organizationId: token.organizationId,
          actorId: token.id,
          actorType: 'ENROLLMENT_TOKEN',
          eventType: 'ENDPOINT_ENROLLED',
          targetType: 'ENDPOINT',
          targetId: endpoint.id,
          outcome: SecurityAuditOutcome.SUCCESS,
        });
        return {
          operationId: dto.operationId,
          endpointId: endpoint.id,
          organizationId: token.organizationId,
          deviceSecret: rawDeviceSecret,
        };
      });
    } catch (error) {
      const raced = await this.recoverEnrollment(dto.operationId, tokenHash);
      if (raced) return raced;
      if (isEndpointIdentifierConflict(error)) {
        throw endpointIdentifierConflict();
      }
      throw error;
    }

    this.logger.log(
      `Endpoint '${dto.hostname}' enrolled successfully with ID ${result.endpointId} in org ${result.organizationId}`,
    );

    return result;
  }

  private async recoverEnrollment(operationId: string, tokenHash: string) {
    const recovery = await this.prisma.enrollmentRecovery.findUnique({
      where: { operationId },
    });
    if (!recovery) return null;

    const token = await this.prisma.enrollmentToken.findUnique({
      where: { id: recovery.enrollmentTokenId },
      select: { tokenHash: true },
    });
    if (!token || token.tokenHash !== tokenHash) {
      throw new UnauthorizedException('Enrollment operation is invalid.');
    }
    if (recovery.expiresAt <= new Date()) {
      await this.prisma.enrollmentRecovery.update({
        where: { id: recovery.id },
        data: { deviceSecretCiphertext: null },
      });
      throw new ConflictException('Enrollment recovery operation expired.');
    }

    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: recovery.endpointId,
        organizationId: recovery.organizationId,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: { id: true },
    });
    if (!endpoint) {
      throw new UnauthorizedException('Endpoint credentials are revoked.');
    }

    await this.prisma.$transaction((tx) =>
      recordSecurityAuditEvent(tx, {
        organizationId: recovery.organizationId,
        actorId: recovery.endpointId,
        actorType: 'ENDPOINT',
        eventType: 'ENDPOINT_ENROLLMENT_RECOVERED',
        targetType: 'ENDPOINT',
        targetId: recovery.endpointId,
        outcome: SecurityAuditOutcome.SUCCESS,
      }),
    );

    if (!recovery.deviceSecretCiphertext) {
      throw new ConflictException('Enrollment recovery operation expired.');
    }
    return {
      operationId,
      endpointId: recovery.endpointId,
      organizationId: recovery.organizationId,
      deviceSecret: decryptRecoverySecret(recovery.deviceSecretCiphertext),
    };
  }
}
