import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { OrganizationStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

const TENANT_ACCESSIBLE_STATUSES = [
  OrganizationStatus.ACTIVE,
  OrganizationStatus.TRIAL,
];

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    if (typeof user.id !== 'string' || user.id.trim().length === 0) {
      throw new ForbiddenException('Authenticated user identity is required.');
    }

    const suppliedOrganizationIds = [
      request.headers['x-organization-id'],
      request.params?.orgId,
      request.query?.organizationId,
    ].filter((value) => value !== undefined && value !== null);

    if (
      suppliedOrganizationIds.length === 0 ||
      suppliedOrganizationIds.some(
        (value) => typeof value !== 'string' || value.trim().length === 0,
      )
    ) {
      throw new ForbiddenException('Organization context is required.');
    }

    const organizationIds = suppliedOrganizationIds.map((value: string) =>
      value.trim(),
    );
    const uniqueOrganizationIds = new Set(organizationIds);

    if (uniqueOrganizationIds.size !== 1) {
      throw new ForbiddenException('Conflicting organization context supplied.');
    }

    const organizationId = organizationIds[0];
    request.organizationId = organizationId;

    // Platform Super Admins may select any organization, but tenant-scoped
    // routes still require an active organization context.
    if (user.role === 'SUPER_ADMIN') {
      const organization = await this.prisma.organization.findFirst({
        where: {
          id: organizationId,
          deletedAt: null,
          status: { in: TENANT_ACCESSIBLE_STATUSES },
        },
        select: { id: true },
      });

      if (!organization) {
        throw new ForbiddenException('Organization is not available.');
      }

      return true;
    }

    const membership = await this.prisma.organizationMember.findFirst({
      where: {
        userId: user.id,
        organizationId,
        joinedAt: { not: null },
        organization: {
          is: {
            deletedAt: null,
            status: { in: TENANT_ACCESSIBLE_STATUSES },
          },
        },
      },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Access denied: You are not a member of the requested organization.',
      );
    }

    request.organizationMember = membership;
    request.organizationId = organizationId;

    return true;
  }
}
