import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';

import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No permissions required
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();

    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated.');
    }

    let userPermissions: string[];

    if (typeof request.organizationId === 'string') {
      // Tenant routes use the selected membership role, not the global JWT role.
      if (user.role === 'SUPER_ADMIN') {
        userPermissions = user.permissions ?? [];
      } else {
        const membership = request.organizationMember;
        if (
          !membership ||
          membership.organizationId !== request.organizationId
        ) {
          throw new ForbiddenException(
            'Organization membership is required for tenant permissions.',
          );
        }

        userPermissions =
          membership.role?.rolePermissions?.map(
            (rolePermission) => rolePermission.permission.name,
          ) ?? [];
      }
    } else {
      userPermissions = user.permissions ?? [];
    }

    const hasPermission = requiredPermissions.every((permission) =>
      userPermissions.includes(permission),
    );

    if (!hasPermission) {
      throw new ForbiddenException('Insufficient permissions.');
    }

    return true;
  }
}
