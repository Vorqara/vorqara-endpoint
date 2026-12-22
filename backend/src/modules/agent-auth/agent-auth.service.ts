import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { EndpointStatus, SecurityAuditOutcome } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';
import { AgentLoginDto } from './dto/agent-login.dto';
import {
  decryptRecoverySecret,
  encryptRecoverySecret,
} from './credential-recovery.crypto';

@Injectable()
export class AgentAuthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgentAuthService.name);
  private cleanupTimer?: NodeJS.Timeout;
  private readonly recoveryWindowMs = 24 * 60 * 60 * 1000;

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit() {
    this.cleanupTimer = setInterval(() => {
      void this.cleanupExpiredOperations().catch((error: unknown) => {
        this.logger.error(
          `Expired credential recovery cleanup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
    }, 60 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  async login(dto: AgentLoginDto) {
    if (
      typeof dto.endpointId !== 'string' ||
      dto.endpointId.trim().length === 0 ||
      typeof dto.deviceSecret !== 'string' ||
      dto.deviceSecret.length === 0
    ) {
      throw new UnauthorizedException(
        'Endpoint identity and device credentials are required.',
      );
    }

    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: dto.endpointId },
    });

    if (!endpoint) {
      throw new UnauthorizedException('Endpoint not registered.');
    }

    if (
      typeof endpoint.organizationId !== 'string' ||
      endpoint.organizationId.trim().length === 0
    ) {
      throw new UnauthorizedException(
        'Endpoint is not associated with an organization.',
      );
    }

    if (
      endpoint.status === EndpointStatus.RETIRED ||
      endpoint.credentialRevokedAt
    ) {
      this.logger.warn(
        `Rejected login attempt for revoked endpoint: ${dto.endpointId}`,
      );
      throw new UnauthorizedException('Endpoint credentials revoked.');
    }

    if (!endpoint.deviceSecretHash) {
      throw new UnauthorizedException(
        'Device credential not configured. Re-enrollment required.',
      );
    }

    const isValid = await bcrypt.compare(
      dto.deviceSecret,
      endpoint.deviceSecretHash,
    );
    if (!isValid) {
      this.logger.warn(`Invalid device secret for endpoint: ${dto.endpointId}`);
      throw new UnauthorizedException('Invalid device credentials.');
    }

    await this.prisma.endpoint.update({
      where: { id: endpoint.id },
      data: {
        lastSeenAt: new Date(),
        connectivityStatus: 'ONLINE',
      },
    });

    const payload = {
      sub: endpoint.id,
      organizationId: endpoint.organizationId,
      credentialIssuedAt: endpoint.credentialIssuedAt.getTime(),
      type: 'agent',
      hostname: endpoint.hostname,
      operatingSystem: endpoint.operatingSystem,
      agentVersion: dto.agentVersion || endpoint.agentVersion,
    };

    const accessToken = await this.jwtService.signAsync(payload);
    return { accessToken, tokenType: 'Bearer', expiresIn: '30d' };
  }

  async rotateSecret(
    endpointId: string,
    operationId: string,
    currentDeviceSecret: string,
  ) {
    const existing = await this.prisma.agentCredentialRecovery.findUnique({
      where: { operationId },
    });
    if (existing) {
      return this.replayRotation(existing, endpointId, currentDeviceSecret);
    }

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
    if (
      !(await bcrypt.compare(currentDeviceSecret, endpoint.deviceSecretHash))
    ) {
      throw new UnauthorizedException('Invalid current device credentials.');
    }

    const newRawSecret = `vorq_devsec_${crypto.randomBytes(32).toString('hex')}`;
    const newHash = await bcrypt.hash(newRawSecret, 12);
    const credentialIssuedAt = new Date(
      Math.max(Date.now(), endpoint.credentialIssuedAt.getTime() + 1),
    );
    const expiresAt = new Date(Date.now() + this.recoveryWindowMs);

    try {
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.endpoint.updateMany({
          where: {
            id: endpoint.id,
            credentialIssuedAt: endpoint.credentialIssuedAt,
            deviceSecretHash: endpoint.deviceSecretHash,
            credentialRevokedAt: null,
            status: { not: EndpointStatus.RETIRED },
          },
          data: {
            deviceSecretHash: newHash,
            credentialIssuedAt,
          },
        });
        if (updated.count !== 1) {
          throw new ConflictException(
            'Endpoint credentials changed during rotation.',
          );
        }

        await tx.agentCredentialRecovery.create({
          data: {
            operationId,
            endpointId: endpoint.id,
            organizationId: endpoint.organizationId,
            previousSecretHash: endpoint.deviceSecretHash!,
            previousIssuedAt: endpoint.credentialIssuedAt,
            rotatedIssuedAt: credentialIssuedAt,
            replacementCiphertext: encryptRecoverySecret(newRawSecret),
            expiresAt,
          },
        });
        await recordSecurityAuditEvent(tx, {
          organizationId: endpoint.organizationId,
          actorId: endpoint.id,
          actorType: 'ENDPOINT',
          eventType: 'DEVICE_SECRET_ROTATION_INITIATED',
          targetType: 'ENDPOINT',
          targetId: endpoint.id,
          outcome: SecurityAuditOutcome.SUCCESS,
        });
      });
    } catch (error) {
      const raced = await this.prisma.agentCredentialRecovery.findUnique({
        where: { operationId },
      });
      if (raced) {
        return this.replayRotation(raced, endpointId, currentDeviceSecret);
      }
      await this.auditRotationFailure(endpoint.organizationId, endpointId);
      throw error;
    }

    return { endpointId, operationId, deviceSecret: newRawSecret, expiresAt };
  }

  async recoverSecret(
    endpointId: string,
    operationId: string,
    currentDeviceSecret: string,
  ) {
    const recovery = await this.prisma.agentCredentialRecovery.findUnique({
      where: { operationId },
    });
    if (!recovery || recovery.endpointId !== endpointId) {
      throw new NotFoundException('Credential recovery operation not found.');
    }
    if (recovery.expiresAt <= new Date()) {
      await this.expireRotation(recovery.id);
      throw new ConflictException(
        'Credential recovery expired; the previous credential was restored when safe.',
      );
    }
    if (
      !recovery.previousSecretHash ||
      !(await bcrypt.compare(currentDeviceSecret, recovery.previousSecretHash))
    ) {
      await this.auditRotationFailure(recovery.organizationId, endpointId);
      throw new UnauthorizedException('Invalid credential recovery proof.');
    }

    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: endpointId,
        organizationId: recovery.organizationId,
        credentialIssuedAt: recovery.rotatedIssuedAt,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: { id: true },
    });
    if (!endpoint) {
      await this.auditRotationFailure(recovery.organizationId, endpointId);
      throw new UnauthorizedException(
        'Endpoint credentials are no longer active.',
      );
    }

    await this.prisma.$transaction((tx) =>
      recordSecurityAuditEvent(tx, {
        organizationId: recovery.organizationId,
        actorId: endpointId,
        actorType: 'ENDPOINT',
        eventType: 'DEVICE_SECRET_ROTATION_RECOVERED',
        targetType: 'ENDPOINT',
        targetId: endpointId,
        outcome: SecurityAuditOutcome.SUCCESS,
      }),
    );

    if (!recovery.replacementCiphertext) {
      throw new ConflictException('Credential recovery operation expired.');
    }
    return {
      endpointId,
      operationId,
      deviceSecret: decryptRecoverySecret(recovery.replacementCiphertext),
      expiresAt: recovery.expiresAt,
    };
  }

  async completeRotation(endpointId: string, operationId: string) {
    const recovery = await this.prisma.agentCredentialRecovery.findUnique({
      where: { operationId },
    });
    if (!recovery || recovery.endpointId !== endpointId) {
      throw new NotFoundException('Credential recovery operation not found.');
    }
    if (recovery.expiresAt <= new Date()) {
      await this.expireRotation(recovery.id);
      throw new ConflictException('Credential rotation operation has expired.');
    }
    if (recovery.completedAt) return { completed: true, operationId };

    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: endpointId,
        organizationId: recovery.organizationId,
        credentialIssuedAt: recovery.rotatedIssuedAt,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: { id: true },
    });
    if (!endpoint) {
      throw new UnauthorizedException('Endpoint credentials are no longer active.');
    }

    await this.prisma.$transaction(async (tx) => {
      const currentEndpoint = await tx.endpoint.findFirst({
        where: {
          id: endpointId,
          organizationId: recovery.organizationId,
          credentialIssuedAt: recovery.rotatedIssuedAt,
          credentialRevokedAt: null,
          status: { not: EndpointStatus.RETIRED },
        },
        select: { id: true },
      });
      if (!currentEndpoint) {
        throw new UnauthorizedException(
          'Endpoint credentials are no longer active.',
        );
      }

      const changed = await tx.agentCredentialRecovery.updateMany({
        where: {
          id: recovery.id,
          completedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { completedAt: new Date() },
      });
      if (!changed.count) {
        const currentRecovery = await tx.agentCredentialRecovery.findUnique({
          where: { id: recovery.id },
          select: { completedAt: true },
        });
        if (!currentRecovery?.completedAt) {
          throw new ConflictException(
            'Credential rotation operation expired before completion.',
          );
        }
      }
      if (changed.count) {
        await tx.agentCredentialRecovery.update({
          where: { id: recovery.id },
          data: {
            previousSecretHash: null,
            previousIssuedAt: null,
            replacementCiphertext: null,
          },
        });
        await recordSecurityAuditEvent(tx, {
          organizationId: recovery.organizationId,
          actorId: endpointId,
          actorType: 'ENDPOINT',
          eventType: 'DEVICE_SECRET_ROTATION_COMPLETED',
          targetType: 'ENDPOINT',
          targetId: endpointId,
          outcome: SecurityAuditOutcome.SUCCESS,
        });
      }
    });
    return { completed: true, operationId };
  }

  async cleanupExpiredOperations() {
    const expired = await this.prisma.agentCredentialRecovery.findMany({
      where: {
        expiresAt: { lte: new Date() },
        completedAt: null,
        previousSecretHash: { not: null },
      },
      select: { id: true },
    });
    for (const recovery of expired) {
      await this.expireRotation(recovery.id);
    }
    await this.prisma.agentCredentialRecovery.updateMany({
      where: {
        expiresAt: { lte: new Date() },
        completedAt: { not: null },
        replacementCiphertext: { not: null },
      },
      data: {
        previousSecretHash: null,
        previousIssuedAt: null,
        replacementCiphertext: null,
      },
    });
    await this.prisma.enrollmentRecovery.updateMany({
      where: {
        expiresAt: { lte: new Date() },
        deviceSecretCiphertext: { not: null },
      },
      data: { deviceSecretCiphertext: null },
    });
  }

  private async replayRotation(
    recovery: {
      id: string;
      endpointId: string;
      organizationId: string;
      rotatedIssuedAt: Date;
      previousSecretHash: string | null;
      replacementCiphertext: string | null;
      expiresAt: Date;
      operationId: string;
    },
    endpointId: string,
    currentDeviceSecret: string,
  ) {
    if (recovery.endpointId !== endpointId) {
      throw new NotFoundException('Credential recovery operation not found.');
    }
    if (recovery.expiresAt <= new Date()) {
      await this.expireRotation(recovery.id);
      throw new ConflictException('Credential rotation operation has expired.');
    }
    if (!recovery.previousSecretHash || !recovery.replacementCiphertext) {
      throw new ConflictException('Credential rotation operation has expired.');
    }
    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: endpointId,
        organizationId: recovery.organizationId,
        credentialIssuedAt: recovery.rotatedIssuedAt,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: { id: true },
    });
    if (!endpoint) {
      await this.auditRotationFailure(recovery.organizationId, endpointId);
      throw new UnauthorizedException(
        'Endpoint credentials are no longer active.',
      );
    }
    if (
      !recovery.previousSecretHash ||
      !(await bcrypt.compare(currentDeviceSecret, recovery.previousSecretHash))
    ) {
      await this.auditRotationFailure(recovery.organizationId, endpointId);
      throw new UnauthorizedException('Invalid current device credentials.');
    }
    await this.prisma.$transaction((tx) =>
      recordSecurityAuditEvent(tx, {
        organizationId: recovery.organizationId,
        actorId: endpointId,
        actorType: 'ENDPOINT',
        eventType: 'DEVICE_SECRET_ROTATION_RECOVERED',
        targetType: 'ENDPOINT',
        targetId: endpointId,
        outcome: SecurityAuditOutcome.SUCCESS,
      }),
    );
    return {
      endpointId,
      operationId: recovery.operationId,
      deviceSecret: decryptRecoverySecret(recovery.replacementCiphertext),
      expiresAt: recovery.expiresAt,
    };
  }

  private async expireRotation(recoveryId: string) {
    await this.prisma.$transaction(async (tx) => {
      const recovery = await tx.agentCredentialRecovery.findUnique({
        where: { id: recoveryId },
      });
      if (!recovery || recovery.expiresAt > new Date()) return;

      if (
        !recovery.completedAt &&
        recovery.previousSecretHash &&
        recovery.previousIssuedAt
      ) {
        const restored = await tx.endpoint.updateMany({
          where: {
            id: recovery.endpointId,
            organizationId: recovery.organizationId,
            credentialIssuedAt: recovery.rotatedIssuedAt,
            credentialRevokedAt: null,
            status: { not: EndpointStatus.RETIRED },
          },
          data: {
            deviceSecretHash: recovery.previousSecretHash,
            credentialIssuedAt: recovery.previousIssuedAt,
          },
        });
        if (restored.count) {
          await recordSecurityAuditEvent(tx, {
            organizationId: recovery.organizationId,
            actorId: recovery.endpointId,
            actorType: 'ENDPOINT',
            eventType: 'DEVICE_SECRET_ROTATION_EXPIRED_ROLLED_BACK',
            targetType: 'ENDPOINT',
            targetId: recovery.endpointId,
            outcome: SecurityAuditOutcome.FAILURE,
          });
        } else {
          await recordSecurityAuditEvent(tx, {
            organizationId: recovery.organizationId,
            actorId: recovery.endpointId,
            actorType: 'ENDPOINT',
            eventType: 'DEVICE_SECRET_ROTATION_EXPIRED_NOT_ROLLED_BACK',
            targetType: 'ENDPOINT',
            targetId: recovery.endpointId,
            outcome: SecurityAuditOutcome.FAILURE,
          });
        }
      }
      await tx.agentCredentialRecovery.update({
        where: { id: recovery.id },
        data: {
          previousSecretHash: null,
          previousIssuedAt: null,
          replacementCiphertext: null,
        },
      });
    });
  }

  private async auditRotationFailure(organizationId: string, endpointId: string) {
    await this.prisma.$transaction((tx) =>
      recordSecurityAuditEvent(tx, {
        organizationId,
        actorId: endpointId,
        actorType: 'ENDPOINT',
        eventType: 'DEVICE_SECRET_ROTATION_RECOVERY_FAILED',
        targetType: 'ENDPOINT',
        targetId: endpointId,
        outcome: SecurityAuditOutcome.FAILURE,
      }),
    );
  }
}
