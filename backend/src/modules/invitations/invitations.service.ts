import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvitationStatus,
  OrganizationStatus,
  Prisma,
  RoleType,
  SecurityAuditOutcome,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';

import { PrismaService } from '../../database/prisma.service';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';
import { AuthService } from '../auth/auth.service';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import {
  INVITABLE_ROLES,
  ORGANIZATION_ADMIN_INVITABLE_ROLES,
  INVITATION_TTL_MILLISECONDS,
  INVITATION_TOKEN_LENGTH,
} from './invitation.constants';

export interface InvitationActor {
  id: string;
  role: string;
  permissions?: string[];
}

const hash = (value: string) =>
  createHash('sha256').update(value, 'utf8').digest('hex');

const normalizeEmail = (email: string) => email.trim().toLowerCase();

const activeInvitationKey = (organizationId: string, email: string) =>
  hash(`${organizationId}\u0000${email}`);

const isAllowedRole = (role: string) =>
  (INVITABLE_ROLES as readonly string[]).includes(role);

const isAllowedRoleForActor = (role: string, actorRole: string) =>
  (ORGANIZATION_ADMIN_INVITABLE_ROLES as readonly string[]).includes(role) ||
  (actorRole === 'SUPER_ADMIN' &&
    (role === 'ORG_ADMIN' || role === 'SECURITY_ADMIN'));

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async issue(
    organizationId: string,
    actor: InvitationActor,
    dto: CreateInvitationDto,
  ) {
    const actorRole = await this.assertOrganizationAdministrator(
      organizationId,
      actor,
    );

    const email = normalizeEmail(dto.email);
    const roleName = dto.role.trim();

    if (!isAllowedRoleForActor(roleName, actorRole)) {
      await this.recordFailure(
        organizationId,
        actor.id,
        'USER_INVITATION_ISSUE_REJECTED',
        'ROLE_NOT_ALLOWED',
      );
      throw new ForbiddenException(
        'The requested role cannot be assigned by invitation.',
      );
    }

    const token = randomBytes(32).toString('base64url');
    const tokenHash = hash(token);
    const activeKey = activeInvitationKey(organizationId, email);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_MILLISECONDS);

    try {
      const result = await this.prisma.$transaction(
        async (tx) => {
          const organization = await tx.organization.findFirst({
            where: {
              id: organizationId,
              deletedAt: null,
            },
            select: { id: true, status: true },
          });

          if (!organization) {
            return { kind: 'organization-not-found' as const };
          }

          if (
            organization.status !== OrganizationStatus.ACTIVE &&
            organization.status !== OrganizationStatus.TRIAL
          ) {
            return { kind: 'organization-unavailable' as const };
          }

          const existingUser = await tx.user.findFirst({
            where: {
              email: { equals: email, mode: 'insensitive' },
            },
            select: { id: true },
          });

          if (existingUser) {
            await recordSecurityAuditEvent(tx, {
              organizationId,
              actorId: actor.id,
              actorType: 'USER',
              eventType: 'USER_INVITATION_ISSUE_REJECTED',
              targetType: 'USER_INVITATION',
              outcome: SecurityAuditOutcome.FAILURE,
              details: { reason: 'EMAIL_ALREADY_HAS_ACCOUNT' },
            });
            return { kind: 'account-exists' as const };
          }

          await tx.dashboardInvitation.updateMany({
            where: {
              organizationId,
              email,
              status: InvitationStatus.PENDING,
              expiresAt: { lte: now },
            },
            data: {
              status: InvitationStatus.EXPIRED,
              activeKey: null,
            },
          });

          const role = await tx.role.findUnique({
            where: {
              name_type: {
                name: roleName,
                type: RoleType.SYSTEM,
              },
            },
            select: { id: true, name: true },
          });

          if (!role) {
            return { kind: 'role-unavailable' as const };
          }

          const invitation = await tx.dashboardInvitation.create({
            data: {
              email,
              tokenHash,
              activeKey,
              organizationId,
              roleId: role.id,
              issuedById: actor.id,
              expiresAt,
            },
            select: {
              id: true,
              email: true,
              organizationId: true,
              expiresAt: true,
            },
          });

          await recordSecurityAuditEvent(tx, {
            organizationId,
            actorId: actor.id,
            actorType: 'USER',
            eventType: 'USER_INVITATION_ISSUED',
            targetType: 'USER_INVITATION',
            targetId: invitation.id,
            outcome: SecurityAuditOutcome.SUCCESS,
            details: { role: role.name, expiresAt: expiresAt.toISOString() },
          });

          return { kind: 'created' as const, invitation, role: role.name };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (result.kind === 'organization-not-found') {
        throw new NotFoundException('Organization not found.');
      }

      if (result.kind === 'organization-unavailable') {
        throw new ConflictException(
          'Invitations cannot be issued for this organization.',
        );
      }

      if (result.kind === 'account-exists') {
        throw new ConflictException(
          'This email address already has an account.',
        );
      }

      if (result.kind === 'role-unavailable') {
        throw new ConflictException('The requested role is unavailable.');
      }

      return {
        ...result.invitation,
        role: result.role,
        token,
        acceptancePath: '/api/invitations/accept',
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      ) {
        await this.recordFailure(
          organizationId,
          actor.id,
          'USER_INVITATION_ISSUE_REJECTED',
          'DUPLICATE_ACTIVE_INVITATION',
        );
        throw new ConflictException(
          'An active invitation already exists for this email and organization.',
        );
      }

      throw error;
    }
  }

  async list(organizationId: string, actor: InvitationActor) {
    await this.assertOrganizationAdministrator(organizationId, actor);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const expired = await tx.dashboardInvitation.updateMany({
        where: {
          organizationId,
          status: InvitationStatus.PENDING,
          expiresAt: { lte: now },
        },
        data: {
          status: InvitationStatus.EXPIRED,
          activeKey: null,
        },
      });

      if (expired.count > 0) {
        await recordSecurityAuditEvent(tx, {
          organizationId,
          actorId: actor.id,
          actorType: 'USER',
          eventType: 'USER_INVITATIONS_EXPIRED',
          targetType: 'USER_INVITATION_BATCH',
          outcome: SecurityAuditOutcome.SUCCESS,
          details: { count: expired.count },
        });
      }

      return tx.dashboardInvitation.findMany({
        where: { organizationId },
        select: {
          id: true,
          email: true,
          status: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
          createdAt: true,
          issuedById: true,
          acceptedByUserId: true,
          role: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async revoke(
    organizationId: string,
    invitationId: string,
    actor: InvitationActor,
  ) {
    await this.assertOrganizationAdministrator(organizationId, actor);
    const now = new Date();

    let result;
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          const invitation = await tx.dashboardInvitation.findFirst({
            where: { id: invitationId, organizationId },
            select: { id: true, status: true, expiresAt: true },
          });

          if (!invitation) {
            return { kind: 'not-found' as const };
          }

          if (
            invitation.status !== InvitationStatus.PENDING ||
            invitation.expiresAt <= now
          ) {
            if (
              invitation.status === InvitationStatus.PENDING &&
              invitation.expiresAt <= now
            ) {
              await tx.dashboardInvitation.updateMany({
                where: {
                  id: invitation.id,
                  status: InvitationStatus.PENDING,
                  expiresAt: { lte: now },
                },
                data: {
                  status: InvitationStatus.EXPIRED,
                  activeKey: null,
                },
              });
            }

            await recordSecurityAuditEvent(tx, {
              organizationId,
              actorId: actor.id,
              actorType: 'USER',
              eventType: 'USER_INVITATION_REVOKE_REJECTED',
              targetType: 'USER_INVITATION',
              targetId: invitation.id,
              outcome: SecurityAuditOutcome.FAILURE,
              details: { reason: 'INVITATION_NOT_PENDING' },
            });

            return { kind: 'not-pending' as const };
          }

          const updated = await tx.dashboardInvitation.updateMany({
            where: {
              id: invitation.id,
              organizationId,
              status: InvitationStatus.PENDING,
              expiresAt: { gt: now },
            },
            data: {
              status: InvitationStatus.REVOKED,
              revokedAt: now,
              activeKey: null,
            },
          });

          if (updated.count !== 1) {
            return { kind: 'not-pending' as const };
          }

          await recordSecurityAuditEvent(tx, {
            organizationId,
            actorId: actor.id,
            actorType: 'USER',
            eventType: 'USER_INVITATION_REVOKED',
            targetType: 'USER_INVITATION',
            targetId: invitation.id,
            outcome: SecurityAuditOutcome.SUCCESS,
          });

          return { kind: 'revoked' as const };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'The invitation changed while it was being revoked.',
        );
      }

      throw error;
    }

    if (result.kind === 'not-found') {
      throw new NotFoundException('Invitation not found.');
    }

    if (result.kind === 'not-pending') {
      throw new ConflictException('Only pending invitations can be revoked.');
    }

    return { id: invitationId, status: InvitationStatus.REVOKED };
  }

  async accept(dto: AcceptInvitationDto) {
    if (
      typeof dto.token !== 'string' ||
      !new RegExp(`^[A-Za-z0-9_-]{${INVITATION_TOKEN_LENGTH}}$`).test(dto.token)
    ) {
      throw new BadRequestException('Invitation cannot be accepted.');
    }

    if (typeof dto.password !== 'string' || dto.password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters.');
    }

    const tokenHash = hash(dto.token);
    const email = normalizeEmail(dto.email);
    const now = new Date();

    let result;
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          const invitation = await tx.dashboardInvitation.findUnique({
            where: { tokenHash },
            include: {
              organization: {
                select: { id: true, status: true, deletedAt: true },
              },
              role: { select: { id: true, name: true } },
            },
          });

          if (!invitation) {
            return { kind: 'rejected' as const };
          }

          if (invitation.status !== InvitationStatus.PENDING) {
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'INVITATION_NOT_PENDING',
            );
            return { kind: 'rejected' as const };
          }

          if (invitation.expiresAt <= now) {
            await tx.dashboardInvitation.updateMany({
              where: {
                id: invitation.id,
                status: InvitationStatus.PENDING,
                expiresAt: { lte: now },
              },
              data: {
                status: InvitationStatus.EXPIRED,
                activeKey: null,
              },
            });
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'INVITATION_EXPIRED',
            );
            return { kind: 'rejected' as const };
          }

          if (normalizeEmail(invitation.email) !== email) {
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'EMAIL_MISMATCH',
            );
            return { kind: 'rejected' as const };
          }

          if (
            invitation.organization.deletedAt ||
            (invitation.organization.status !== OrganizationStatus.ACTIVE &&
              invitation.organization.status !== OrganizationStatus.TRIAL)
          ) {
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'ORGANIZATION_UNAVAILABLE',
            );
            return { kind: 'rejected' as const };
          }

          const existingUser = await tx.user.findFirst({
            where: {
              email: { equals: email, mode: 'insensitive' },
            },
            select: { id: true },
          });

          if (existingUser) {
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'EMAIL_ALREADY_HAS_ACCOUNT',
            );
            return { kind: 'rejected' as const };
          }

          if (!isAllowedRole(invitation.role.name)) {
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'ROLE_NOT_ALLOWED',
            );
            return { kind: 'rejected' as const };
          }

          const passwordHash = await bcrypt.hash(dto.password, 12);
          const consumed = await tx.dashboardInvitation.updateMany({
            where: {
              id: invitation.id,
              tokenHash,
              status: InvitationStatus.PENDING,
              expiresAt: { gt: now },
            },
            data: {
              status: InvitationStatus.ACCEPTED,
              acceptedAt: now,
              activeKey: null,
            },
          });

          if (consumed.count !== 1) {
            await this.recordAcceptanceFailure(
              tx,
              invitation.organizationId,
              invitation.id,
              'INVITATION_ALREADY_CONSUMED',
            );
            return { kind: 'rejected' as const };
          }

          const user = await tx.user.create({
            data: {
              firstName: dto.firstName,
              lastName: dto.lastName,
              email: invitation.email,
              passwordHash,
              role: invitation.role.name,
            },
          });

          await tx.organizationMember.create({
            data: {
              organizationId: invitation.organizationId,
              userId: user.id,
              roleId: invitation.roleId,
              isOwner: false,
              invitedAt: invitation.createdAt,
              joinedAt: now,
            },
          });

          await tx.dashboardInvitation.update({
            where: { id: invitation.id },
            data: { acceptedByUserId: user.id },
          });

          await recordSecurityAuditEvent(tx, {
            organizationId: invitation.organizationId,
            actorId: user.id,
            actorType: 'USER',
            eventType: 'USER_INVITATION_ACCEPTED',
            targetType: 'USER_INVITATION',
            targetId: invitation.id,
            outcome: SecurityAuditOutcome.SUCCESS,
            details: { role: invitation.role.name },
          });

          return { kind: 'accepted' as const, user };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      ) {
        throw new BadRequestException('Invitation cannot be accepted.');
      }

      throw error;
    }

    if (result.kind !== 'accepted') {
      throw new BadRequestException('Invitation cannot be accepted.');
    }

    return this.authService.createSession(result.user);
  }

  private async assertOrganizationAdministrator(
    organizationId: string,
    actor: InvitationActor,
  ): Promise<string> {
    if (actor.role === 'SUPER_ADMIN') {
      const organization = await this.prisma.organization.findFirst({
        where: {
          id: organizationId,
          deletedAt: null,
          status: { in: [OrganizationStatus.ACTIVE, OrganizationStatus.TRIAL] },
        },
        select: { id: true },
      });
      if (!organization) {
        throw new NotFoundException('Organization not found.');
      }
      return 'SUPER_ADMIN';
    }

    const membership = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId,
        userId: actor.id,
        joinedAt: { not: null },
        role: {
          is: {
            name: 'ORG_ADMIN',
            type: RoleType.SYSTEM,
            rolePermissions: {
              some: {
                permission: {
                  is: { name: PERMISSIONS.USERS_CREATE },
                },
              },
            },
          },
        },
        organization: {
          is: {
            deletedAt: null,
            status: { in: [OrganizationStatus.ACTIVE, OrganizationStatus.TRIAL] },
          },
        },
      },
      select: { id: true, role: { select: { name: true } } },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Only organization administrators may manage invitations.',
      );
    }

    return membership.role.name;
  }

  private async recordFailure(
    organizationId: string,
    actorId: string,
    eventType: string,
    reason: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId,
        actorType: 'USER',
        eventType,
        targetType: 'USER_INVITATION',
        outcome: SecurityAuditOutcome.FAILURE,
        details: { reason },
      });
    });
  }

  private async recordAcceptanceFailure(
    tx: Prisma.TransactionClient,
    organizationId: string,
    invitationId: string,
    reason: string,
  ) {
    await recordSecurityAuditEvent(tx, {
      organizationId,
      actorType: 'ANONYMOUS',
      eventType: 'USER_INVITATION_ACCEPTANCE_REJECTED',
      targetType: 'USER_INVITATION',
      targetId: invitationId,
      outcome: SecurityAuditOutcome.FAILURE,
      details: { reason },
    });
  }
}
