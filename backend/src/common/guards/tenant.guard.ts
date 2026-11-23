import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    // Platform Super Admin bypasses organization-specific membership checks
    if (user.role === 'SUPER_ADMIN') {
      return true;
    }

    const organizationId =
      request.headers['x-organization-id'] ||
      request.params?.orgId ||
      request.query?.organizationId;

    if (!organizationId) {
      return true;
    }

    const membership = await this.prisma.organizationMember.findFirst({
      where: {
        userId: user.id,
        organizationId: String(organizationId),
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
