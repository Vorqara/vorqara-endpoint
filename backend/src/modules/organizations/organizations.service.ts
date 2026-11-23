import {
  Injectable,
  ConflictException,
  Logger,
} from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(createOrganizationDto: CreateOrganizationDto, userId?: string) {
    // Check whether the slug already exists
    const existingSlug = await this.prisma.organization.findUnique({
      where: {
        slug: createOrganizationDto.slug,
      },
    });

    if (existingSlug) {
      throw new ConflictException(
        'Organization slug already exists.',
      );
    }

    // Check whether the email already exists
    if (createOrganizationDto.email) {
      const existingEmail = await this.prisma.organization.findFirst({
        where: {
          email: createOrganizationDto.email,
        },
      });

      if (existingEmail) {
        throw new ConflictException(
          'Organization email already exists.',
        );
      }
    }

    // Create the organization
    const organization = await this.prisma.organization.create({
      data: createOrganizationDto,
    });

    // If userId provided, automatically assign as owner with ORG_ADMIN role
    if (userId) {
      const orgAdminRole = await this.prisma.role.findFirst({
        where: { name: 'ORG_ADMIN' },
      });

      if (orgAdminRole) {
        await this.prisma.organizationMember.create({
          data: {
            organizationId: organization.id,
            userId,
            roleId: orgAdminRole.id,
            isOwner: true,
            joinedAt: new Date(),
          },
        });
      }
    }

    this.logger.log(
      `Organization created: ${organization.name}`,
    );

    return organization;
  }

  async findAll(user?: any) {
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

    // Otherwise, restrict to organizations where the user is an active member
    if (user?.id) {
      return this.prisma.organization.findMany({
        where: {
          deletedAt: null,
          members: {
            some: {
              userId: user.id,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });
    }

    // Fallback if no user context
    return this.prisma.organization.findMany({
      where: {
        deletedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
