import { Reflector } from '@nestjs/core';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PermissionsGuard } from './permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

describe('PermissionsGuard (Security & Access Control)', () => {
  let guard: PermissionsGuard;
  let reflector: {
    getAllAndOverride: jest.Mock;
  };

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };
    guard = new PermissionsGuard(reflector as unknown as Reflector);
  });

  const createMockContext = (
    user?: any,
    requestFields: Record<string, any> = {},
  ): ExecutionContext => {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ ...requestFields, user }),
      }),
    } as unknown as ExecutionContext;
  };

  it('should allow access if no permissions are required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const context = createMockContext({ id: 'user-1' });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException if user is not authenticated', () => {
    reflector.getAllAndOverride.mockReturnValue(['users:read']);
    const context = createMockContext(undefined);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should allow access when user has all required permissions', () => {
    reflector.getAllAndOverride.mockReturnValue(['users:read', 'devices:read']);
    const context = createMockContext({
      id: 'user-1',
      permissions: ['users:read', 'devices:read', 'alerts:read'],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException when user lacks one or more required permissions', () => {
    reflector.getAllAndOverride.mockReturnValue(['users:delete']);
    const context = createMockContext({
      id: 'user-1',
      permissions: ['users:read'],
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('should verify exact permission string match (colon vs dot verification)', () => {
    reflector.getAllAndOverride.mockReturnValue(['users:read']);
    const contextWithDot = createMockContext({
      id: 'user-1',
      permissions: ['users.read'], // old wrong dot notation
    });

    // Should reject because 'users.read' does not match required 'users:read'
    expect(() => guard.canActivate(contextWithDot)).toThrow(ForbiddenException);
  });

  it('uses the requested organization membership role for tenant permissions', () => {
    reflector.getAllAndOverride.mockReturnValue(['devices:read']);
    const context = createMockContext(
      {
        id: 'user-1',
        role: 'ORG_ADMIN',
        permissions: ['devices:read'],
      },
      {
        organizationId: 'org-1',
        organizationMember: {
          organizationId: 'org-1',
          role: {
            rolePermissions: [{ permission: { name: 'reports:read' } }],
          },
        },
      },
    );

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('allows a tenant permission granted by the selected membership role', () => {
    reflector.getAllAndOverride.mockReturnValue(['devices:read']);
    const context = createMockContext(
      { id: 'user-1', role: 'VIEWER', permissions: [] },
      {
        organizationId: 'org-1',
        organizationMember: {
          organizationId: 'org-1',
          role: {
            rolePermissions: [{ permission: { name: 'devices:read' } }],
          },
        },
      },
    );

    expect(guard.canActivate(context)).toBe(true);
  });

  it('fails closed when tenant context has no matching membership', () => {
    reflector.getAllAndOverride.mockReturnValue(['devices:read']);
    const context = createMockContext(
      { id: 'user-1', role: 'ORG_ADMIN', permissions: ['devices:read'] },
      {
        organizationId: 'org-1',
        organizationMember: {
          organizationId: 'org-2',
          role: {
            rolePermissions: [{ permission: { name: 'devices:read' } }],
          },
        },
      },
    );

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('retains explicit global permissions for SUPER_ADMIN tenant access', () => {
    reflector.getAllAndOverride.mockReturnValue(['devices:read']);
    const context = createMockContext(
      { id: 'admin-1', role: 'SUPER_ADMIN', permissions: ['devices:read'] },
      { organizationId: 'org-1' },
    );

    expect(guard.canActivate(context)).toBe(true);
  });
});
