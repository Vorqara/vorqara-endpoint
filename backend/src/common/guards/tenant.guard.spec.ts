import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantGuard } from './tenant.guard';

describe('TenantGuard', () => {
  let guard: TenantGuard;
  let prisma: {
    organization: {
      findFirst: jest.Mock;
    };
    organizationMember: {
      findFirst: jest.Mock;
    };
  };

  const createContext = (request: Record<string, any>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    prisma = {
      organization: {
        findFirst: jest.fn().mockResolvedValue({ id: 'org-1' }),
      },
      organizationMember: {
        findFirst: jest.fn(),
      },
    };
    guard = new TenantGuard(prisma as unknown as PrismaService);
  });

  it('rejects missing organization context for regular users', async () => {
    await expect(
      guard.canActivate(
        createContext({ user: { id: 'user-1', role: 'ORG_ADMIN' }, headers: {}, params: {}, query: {} }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects requests without an authenticated user identity', async () => {
    await expect(
      guard.canActivate(
        createContext({
          user: { role: 'ORG_ADMIN' },
          headers: { 'x-organization-id': 'org-1' },
          params: {},
          query: {},
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
  });

  it('requires explicit organization context even for platform administrators', async () => {
    await expect(
      guard.canActivate(
        createContext({ user: { id: 'admin-1', role: 'SUPER_ADMIN' }, headers: {}, params: {}, query: {} }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('sets the resolved organization and permits a member', async () => {
    const request: Record<string, any> = {
      user: { id: 'user-1', role: 'ORG_ADMIN' },
      headers: { 'x-organization-id': 'org-1' },
      params: {},
      query: {},
    };
    prisma.organizationMember.findFirst.mockResolvedValue({
      organizationId: 'org-1',
      role: { rolePermissions: [] },
    });

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.organizationId).toBe('org-1');
    expect(request.organizationMember.role.rolePermissions).toEqual([]);
    expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        organizationId: 'org-1',
        joinedAt: { not: null },
        organization: {
          is: {
            deletedAt: null,
            status: { in: ['ACTIVE', 'TRIAL'] },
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
  });

  it('rejects organization memberships that have not been accepted', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue(null);

    await expect(
      guard.canActivate(
        createContext({
          user: { id: 'user-1', role: 'ORG_ADMIN' },
          headers: { 'x-organization-id': 'org-1' },
          params: {},
          query: {},
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects when supplied organization contexts conflict', async () => {
    await expect(
      guard.canActivate(
        createContext({
          user: { id: 'user-1', role: 'ORG_ADMIN' },
          headers: { 'x-organization-id': 'org-1' },
          params: { orgId: 'org-2' },
          query: {},
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
  });

  it('allows a platform administrator to select an explicit organization', async () => {
    const request: Record<string, any> = {
      user: { id: 'admin-1', role: 'SUPER_ADMIN' },
      headers: {},
      params: { orgId: 'org-1' },
      query: {},
    };

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.organizationId).toBe('org-1');
    expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
  });

  it.each(['SUSPENDED', 'ARCHIVED', 'deleted'])(
    'rejects tenant access when an organization is %s',
    async (state) => {
      prisma.organizationMember.findFirst.mockResolvedValue(null);

      await expect(
        guard.canActivate(
          createContext({
            user: { id: 'user-1', role: 'ORG_ADMIN' },
            headers: { 'x-organization-id': 'org-1' },
            params: {},
            query: {},
          }),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organization: {
              is: {
                deletedAt: null,
                status: { in: ['ACTIVE', 'TRIAL'] },
              },
            },
          }),
        }),
      );
    },
  );

  it('does not let SUPER_ADMIN bypass an unavailable organization lifecycle state', async () => {
    prisma.organization.findFirst.mockResolvedValue(null);

    await expect(
      guard.canActivate(
        createContext({
          user: { id: 'admin-1', role: 'SUPER_ADMIN' },
          headers: { 'x-organization-id': 'org-1' },
          params: {},
          query: {},
        }),
      ),
    ).rejects.toThrow('Organization is not available.');
  });
});
