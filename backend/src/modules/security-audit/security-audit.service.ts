import { Injectable } from '@nestjs/common';
import { Prisma, SecurityAuditOutcome } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

export interface SecurityAuditEventInput {
  organizationId?: string | null;
  actorId?: string | null;
  actorType?: string | null;
  eventType: string;
  targetType: string;
  targetId?: string | null;
  outcome: SecurityAuditOutcome;
  details?: Prisma.InputJsonValue;
}

export async function recordSecurityAuditEvent(
  transaction: Prisma.TransactionClient,
  event: SecurityAuditEventInput,
): Promise<void> {
  await transaction.securityAuditEvent.create({ data: event });
}

@Injectable()
export class SecurityAuditService {
  constructor(private readonly prisma: PrismaService) {}

  listOrganizationEvents(organizationId: string, limit: number) {
    return this.prisma.securityAuditEvent.findMany({
      where: { organizationId },
      select: {
        id: true,
        organizationId: true,
        actorId: true,
        actorType: true,
        eventType: true,
        targetType: true,
        targetId: true,
        outcome: true,
        details: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  listSystemEvents(limit: number) {
    return this.prisma.securityAuditEvent.findMany({
      where: { organizationId: null },
      select: {
        id: true,
        organizationId: true,
        actorId: true,
        actorType: true,
        eventType: true,
        targetType: true,
        targetId: true,
        outcome: true,
        details: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
