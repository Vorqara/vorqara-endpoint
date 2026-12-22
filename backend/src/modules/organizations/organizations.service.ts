import {
  Injectable,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { OrganizationStatus, RoleType, SecurityAuditOutcome } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(createOrganizationDto: CreateOrganizationDto, userId?: string) {
    const organization = await this.prisma.$transaction(async (tx) => {
      const existingSlug = await tx.organization.findUnique({
        where: {
          slug: createOrganizationDto.slug,
        },
      });

      if (existingSlug) {
        throw new ConflictException(
          'Organization slug already exists.',
        );
      }

      const existingEmail = await tx.organization.findFirst({
        where: { email: createOrganizationDto.email },
      });

      if (existingEmail) {
        throw new ConflictException(
          'Organization email already exists.',
        );
      }

      const createdOrganization = await tx.organization.create({
        data: createOrganizationDto,
      });

      if (userId) {
        const orgAdminRole = await tx.role.findFirst({
          where: { name: 'ORG_ADMIN', type: RoleType.SYSTEM },
        });

        if (orgAdminRole) {
          await tx.organizationMember.create({
            data: {
              organizationId: createdOrganization.id,
              userId,
              roleId: orgAdminRole.id,
              isOwner: true,
              joinedAt: new Date(),
            },
          });
        }
      }

      await recordSecurityAuditEvent(tx, {
        organizationId: createdOrganization.id,
        actorId: userId,
        actorType: userId ? 'USER' : 'SYSTEM',
        eventType: 'ORGANIZATION_CREATED',
        targetType: 'ORGANIZATION',
        targetId: createdOrganization.id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });

      return createdOrganization;
    });

    this.logger.log(
      `Organization created: ${organization.name}`,
    );

    return organization;
  }

  async findAll(user: { id: string; role: string }) {
    // Platform Super Admin can view all non-deleted organizations
    if (user?.role === 'SUPER_ADMIN') {
      return this.prisma.organization.findMany({
        where: {
          deletedAt: null,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });
    }

    if (!user.id) {
      throw new ForbiddenException('Authenticated user context is required.');
    }

    // Otherwise, restrict to organizations where the user is an active member
    return this.prisma.organization.findMany({
      where: {
        deletedAt: null,
        status: {
          in: [OrganizationStatus.ACTIVE, OrganizationStatus.TRIAL],
        },
        members: {
          some: {
            userId: user.id,
            joinedAt: { not: null },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
