import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

import { PrismaService } from '../../database/prisma.service';
import { AuthService } from '../auth/auth.service';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { InvitationActor, InvitationsService } from './invitations.service';

const TOKEN = 'A'.repeat(43);
const EMAIL = 'invitee@example.test';
const ORGANIZATION_ID = 'organization-1';
const ROLE_ID = 'role-viewer';

describe('InvitationsService', () => {
  let service: InvitationsService;
  let prisma: PrismaService;
  let tx: any;
  let authService: { createSession: jest.Mock };

  const superAdmin: InvitationActor = {
    id: 'super-admin-1',
    role: 'SUPER_ADMIN',
    permissions: ['*'],
  };

  const organizationAdmin: InvitationActor = {
    id: 'org-admin-1',
    role: 'VIEWER',
    permissions: [],
  };

  const pendingInvitation = (overrides = {}) => ({
    id: 'invitation-1',
    email: EMAIL,
    tokenHash: createHash('sha256').update(TOKEN).digest('hex'),
    activeKey: 'active-key',
    organizationId: ORGANIZATION_ID,
    roleId: ROLE_ID,
    issuedById: superAdmin.id,
    acceptedByUserId: null,
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 60_000),
    acceptedAt: null,
    revokedAt: null,
    createdAt: new Date(),
    organization: {
      id: ORGANIZATION_ID,
      status: 'ACTIVE',
      deletedAt: null,
    },
    role: { id: ROLE_ID, name: 'VIEWER' },
    ...overrides,
  });

  beforeEach(() => {
    tx = {
      organization: {
        findFirst: jest.fn().mockResolvedValue({
          id: ORGANIZATION_ID,
          status: 'ACTIVE',
        }),
      },
      dashboardInvitation: {
        create: jest.fn().mockResolvedValue({
          id: 'invitation-1',
          email: EMAIL,
          organizationId: ORGANIZATION_ID,
          expiresAt: new Date(Date.now() + 60_000),
        }),
        findUnique: jest.fn().mockResolvedValue(pendingInvitation()),
        findFirst: jest.fn().mockResolvedValue(pendingInvitation()),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      role: {
        findUnique: jest.fn().mockResolvedValue({
          id: ROLE_ID,
          name: 'VIEWER',
        }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'user-1',
          email: EMAIL,
          firstName: 'New',
          lastName: 'Member',
          passwordHash: 'hashed-password',
          role: 'VIEWER',
          isActive: true,
        }),
      },
      organizationMember: {
        create: jest.fn().mockResolvedValue({ id: 'membership-1' }),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    const database = {
      organization: {
        findFirst: jest.fn().mockResolvedValue({ id: ORGANIZATION_ID }),
      },
      organizationMember: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership-1',
          role: { name: 'ORG_ADMIN' },
        }),
      },
      $transaction: jest.fn(
        async (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    };
    prisma = database as unknown as PrismaService;
    authService = {
      createSession: jest.fn().mockResolvedValue({
        accessToken: 'signed-session-token',
        user: { id: 'user-1', email: EMAIL, role: 'VIEWER' },
      }),
    };

    service = new InvitationsService(
      prisma,
      authService as unknown as AuthService,
    );
  });

  it('issues a 256-bit token once and stores only its cryptographic hash', async () => {
    const result = await service.issue(ORGANIZATION_ID, superAdmin, {
      email: EMAIL,
      role: 'VIEWER',
    } as CreateInvitationDto);
    const createData = tx.dashboardInvitation.create.mock.calls[0][0].data;

    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createData.tokenHash).toBe(
      createHash('sha256').update(result.token).digest('hex'),
    );
    expect(createData).not.toHaveProperty('token');
    expect(JSON.stringify(createData)).not.toContain(result.token);
    expect(tx.securityAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'USER_INVITATION_ISSUED',
          outcome: 'SUCCESS',
        }),
      }),
    );
  });

  it('requires an organization-admin membership with users:create permission', async () => {
    (prisma.organizationMember.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(
      service.issue(ORGANIZATION_ID, organizationAdmin, {
        email: EMAIL,
        role: 'VIEWER',
      } as CreateInvitationDto),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.dashboardInvitation.create).not.toHaveBeenCalled();
  });

  it('uses the organization membership role instead of the global user role', async () => {
    const result = await service.issue(ORGANIZATION_ID, organizationAdmin, {
      email: EMAIL,
      role: 'VIEWER',
    } as CreateInvitationDto);

    expect(result.role).toBe('VIEWER');
    expect(tx.dashboardInvitation.create).toHaveBeenCalledTimes(1);
    expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: ORGANIZATION_ID,
          userId: organizationAdmin.id,
          role: {
            is: expect.objectContaining({
              name: 'ORG_ADMIN',
              rolePermissions: {
                some: {
                  permission: {
                    is: { name: PERMISSIONS.USERS_CREATE },
                  },
                },
              },
            }),
          },
        }),
      }),
    );
  });

  it.each(['ORG_ADMIN', 'SECURITY_ADMIN', 'SUPER_ADMIN'])(
    'rejects invitations assigning the privileged role %s and audits the attempt',
    async (role) => {
      await expect(
        service.issue(ORGANIZATION_ID, organizationAdmin, {
          email: EMAIL,
          role,
        } as CreateInvitationDto),
      ).rejects.toThrow(ForbiddenException);
      expect(tx.dashboardInvitation.create).not.toHaveBeenCalled();
      expect(tx.securityAuditEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventType: 'USER_INVITATION_ISSUE_REJECTED',
            details: { reason: 'ROLE_NOT_ALLOWED' },
          }),
        }),
      );
    },
  );

  it('allows a SUPER_ADMIN to invite an organization administrator', async () => {
    tx.role.findUnique.mockResolvedValue({
      id: 'role-org-admin',
      name: 'ORG_ADMIN',
    });

    const result = await service.issue(ORGANIZATION_ID, superAdmin, {
      email: EMAIL,
      role: 'ORG_ADMIN',
    } as CreateInvitationDto);

    expect(result.role).toBe('ORG_ADMIN');
    expect(tx.dashboardInvitation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ roleId: 'role-org-admin' }),
      }),
    );
  });

  it('refuses invitations for an email that already has an account', async () => {
    tx.user.findFirst.mockResolvedValue({ id: 'existing-user' });

    await expect(
      service.issue(ORGANIZATION_ID, superAdmin, {
        email: EMAIL,
        role: 'VIEWER',
      } as CreateInvitationDto),
    ).rejects.toThrow(ConflictException);
    expect(tx.dashboardInvitation.create).not.toHaveBeenCalled();
    expect(tx.securityAuditEvent.create).toHaveBeenCalled();
  });

  it('handles a concurrent active-invitation duplicate explicitly', async () => {
    tx.dashboardInvitation.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.16.2',
      }),
    );

    await expect(
      service.issue(ORGANIZATION_ID, superAdmin, {
        email: EMAIL,
        role: 'VIEWER',
      } as CreateInvitationDto),
    ).rejects.toThrow(ConflictException);
    expect(tx.securityAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'USER_INVITATION_ISSUE_REJECTED',
          details: { reason: 'DUPLICATE_ACTIVE_INVITATION' },
        }),
      }),
    );
  });

  it('returns tenant-scoped invitation listings without token material', async () => {
    const result = await service.list(ORGANIZATION_ID, superAdmin);

    expect(result).toEqual([]);
    expect(tx.dashboardInvitation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORGANIZATION_ID },
        select: expect.not.objectContaining({
          token: expect.anything(),
          tokenHash: expect.anything(),
          activeKey: expect.anything(),
        }),
      }),
    );
  });

  it('revokes a pending invitation and records the audit event', async () => {
    const result = await service.revoke(
      ORGANIZATION_ID,
      'invitation-1',
      superAdmin,
    );

    expect(result.status).toBe('REVOKED');
    expect(tx.dashboardInvitation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PENDING' }),
        data: expect.objectContaining({
          status: 'REVOKED',
          activeKey: null,
        }),
      }),
    );
    expect(tx.securityAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'USER_INVITATION_REVOKED',
          outcome: 'SUCCESS',
        }),
      }),
    );
  });

  it('accepts an invitation with its bound email, role, and organization', async () => {
    const session = await service.accept({
      token: TOKEN,
      email: EMAIL,
      firstName: 'New',
      lastName: 'Member',
      password: 'valid-pass',
      role: 'SUPER_ADMIN',
      organizationId: 'other-organization',
    } as AcceptInvitationDto);

    expect(session.accessToken).toBe('signed-session-token');
    expect(tx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: EMAIL,
          role: 'VIEWER',
          passwordHash: expect.any(String),
        }),
      }),
    );
    expect(tx.organizationMember.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: ORGANIZATION_ID,
        roleId: ROLE_ID,
        userId: 'user-1',
        joinedAt: expect.any(Date),
      }),
    });
    expect(tx.securityAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'USER_INVITATION_ACCEPTED',
          organizationId: ORGANIZATION_ID,
          outcome: 'SUCCESS',
        }),
      }),
    );
  });

  it('rejects an email mismatch and records a tenant-scoped failure', async () => {
    await expect(
      service.accept({
        token: TOKEN,
        email: 'other@example.test',
        firstName: 'New',
        lastName: 'Member',
        password: 'valid-pass',
      } as AcceptInvitationDto),
    ).rejects.toThrow(BadRequestException);

    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.securityAuditEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: ORGANIZATION_ID,
          outcome: 'FAILURE',
          details: { reason: 'EMAIL_MISMATCH' },
        }),
      }),
    );
  });

  it('rejects invalid tokens without creating users', async () => {
    tx.dashboardInvitation.findUnique.mockResolvedValue(null);

    await expect(
      service.accept({
        token: TOKEN,
        email: EMAIL,
        firstName: 'New',
        lastName: 'Member',
        password: 'valid-pass',
      } as AcceptInvitationDto),
    ).rejects.toThrow(BadRequestException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', { expiresAt: new Date(Date.now() - 1) }],
    ['revoked', { status: 'REVOKED' }],
    ['replayed', { status: 'ACCEPTED' }],
  ])('rejects %s invitations', async (_label, overrides) => {
    tx.dashboardInvitation.findUnique.mockResolvedValue(
      pendingInvitation(overrides),
    );

    await expect(
      service.accept({
        token: TOKEN,
        email: EMAIL,
        firstName: 'New',
        lastName: 'Member',
        password: 'valid-pass',
      } as AcceptInvitationDto),
    ).rejects.toThrow(BadRequestException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('rejects passwords that do not meet the existing minimum length', async () => {
    await expect(
      service.accept({
        token: TOKEN,
        email: EMAIL,
        firstName: 'New',
        lastName: 'Member',
        password: 'short',
      } as AcceptInvitationDto),
    ).rejects.toThrow(BadRequestException);
    expect(tx.dashboardInvitation.findUnique).not.toHaveBeenCalled();
  });

  it('allows only one concurrent acceptance of the same invitation', async () => {
    tx.dashboardInvitation.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const attempts = await Promise.allSettled([
      service.accept({
        token: TOKEN,
        email: EMAIL,
        firstName: 'New',
        lastName: 'Member',
        password: 'valid-pass',
      } as AcceptInvitationDto),
      service.accept({
        token: TOKEN,
        email: EMAIL,
        firstName: 'New',
        lastName: 'Member',
        password: 'valid-pass',
      } as AcceptInvitationDto),
    ]);

    expect(
      attempts.filter((attempt) => attempt.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      attempts.filter((attempt) => attempt.status === 'rejected'),
    ).toHaveLength(1);
    expect(tx.user.create).toHaveBeenCalledTimes(1);
    expect(authService.createSession).toHaveBeenCalledTimes(1);
  });
});
