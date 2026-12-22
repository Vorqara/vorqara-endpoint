import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import * as bcrypt from 'bcrypt';
import {
  Prisma,
  RoleType,
  SecurityAuditOutcome,
  User,
} from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';

import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

export type SafeUser = Omit<User, 'passwordHash'>;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  public sanitizeUser<T extends { passwordHash?: string }>(
    user: T,
  ): Omit<T, 'passwordHash'> {
    if (!user) return user;
    const { passwordHash: _, ...safeUser } = user;
    return safeUser;
  }

  async create(createUserDto: CreateUserDto, actorId?: string) {
    const existingUser =
      await this.prisma.user.findUnique({
        where: {
          email: createUserDto.email,
        },
      });

    if (existingUser) {
      throw new ConflictException(
        'Email already exists.',
      );
    }

    const passwordHash =
      await bcrypt.hash(
        createUserDto.password,
        12,
      );

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          firstName: createUserDto.firstName,
          lastName: createUserDto.lastName,
          email: createUserDto.email,
          phone: createUserDto.phone,
          passwordHash,
        },
      });

      await recordSecurityAuditEvent(tx, {
        actorId,
        actorType: actorId ? 'USER' : 'SYSTEM',
        eventType: 'USER_CREATED',
        targetType: 'USER',
        targetId: user.id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });

      return this.sanitizeUser(user);
    });
  }

  async findAll() {
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return users.map((user) => this.sanitizeUser(user));
  }

  async findOne(id: string) {
    const user =
      await this.prisma.user.findUnique({
        where: {
          id,
        },
      });

    if (!user || user.deletedAt) {
      throw new NotFoundException(
        'User not found.',
      );
    }

    return this.sanitizeUser(user);
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: {
        id,
      },
    });

    if (!user || user.deletedAt || !user.isActive) {
      return null;
    }

    return this.sanitizeUser(user);
  }

  async findByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: {
        email,
        deletedAt: null,
      },
    });
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actorId: string,
  ) {
    const { password, ...rest } = dto;
    const updateData: Prisma.UserUpdateInput = { ...rest };

    if (password) {
      updateData.passwordHash = await bcrypt.hash(password, 12);
    }

    return this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { id },
        select: { id: true, deletedAt: true },
      });
      if (!existingUser || existingUser.deletedAt) {
        throw new NotFoundException('User not found.');
      }

      const updatedUser = await tx.user.update({
        where: { id },
        data: updateData,
      });
      await recordSecurityAuditEvent(tx, {
        actorId,
        actorType: 'USER',
        eventType: 'USER_UPDATED',
        targetType: 'USER',
        targetId: id,
        outcome: SecurityAuditOutcome.SUCCESS,
        details: { fields: Object.keys(dto) },
      });

      return this.sanitizeUser(updatedUser);
    });
  }

  async remove(id: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { id },
        select: { id: true, deletedAt: true },
      });
      if (!existingUser || existingUser.deletedAt) {
        throw new NotFoundException('User not found.');
      }

      const deletedUser = await tx.user.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      await recordSecurityAuditEvent(tx, {
        actorId,
        actorType: 'USER',
        eventType: 'USER_DELETED',
        targetType: 'USER',
        targetId: id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });

      return this.sanitizeUser(deletedUser);
    });
  }

  /**
   * Loads every permission belonging to
   * the user's current role.
   *
   * Beta Architecture:
   *
   * User.role
   *      ↓
   * Role
   *      ↓
   * RolePermission
   *      ↓
   * Permission
   */
  async getUserPermissions(
    userId: string,
  ): Promise<string[]> {
    const user =
      await this.prisma.user.findUnique({
        where: {
          id: userId,
        },
      });

    if (!user || user.deletedAt || !user.isActive) {
      return [];
    }

    // SUPER_ADMIN bypass
    if (user.role === 'SUPER_ADMIN') {
      const permissions =
        await this.prisma.permission.findMany({
          orderBy: {
            name: 'asc',
          },
        });

      return permissions.map(
        (permission) => permission.name,
      );
    }

    const role =
      await this.prisma.role.findFirst({
        where: {
          name: user.role,
          type: RoleType.SYSTEM,
        },
      });

    if (!role) {
      return [];
    }

    const rolePermissions =
      await this.prisma.rolePermission.findMany({
        where: {
          roleId: role.id,
        },
        include: {
          permission: true,
        },
      });

    return rolePermissions.map(
      (rp) => rp.permission.name,
    );
  }
}
