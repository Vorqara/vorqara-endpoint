import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import * as bcrypt from 'bcrypt';
import { Prisma, User } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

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

  async create(createUserDto: CreateUserDto) {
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

    const user = await this.prisma.user.create({
      data: {
        firstName: createUserDto.firstName,
        lastName: createUserDto.lastName,
        email: createUserDto.email,
        phone: createUserDto.phone,
        passwordHash,
      },
    });

    return this.sanitizeUser(user);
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

    if (!user || user.deletedAt) {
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
  ) {
    await this.findOne(id);

    const { password, ...rest } = dto;
    const updateData: Prisma.UserUpdateInput = { ...rest };

    if (password) {
      updateData.passwordHash = await bcrypt.hash(password, 12);
    }

    const updatedUser = await this.prisma.user.update({
      where: {
        id,
      },
      data: updateData,
    });

    return this.sanitizeUser(updatedUser);
  }

  async remove(id: string) {
    await this.findOne(id);

    const deletedUser = await this.prisma.user.update({
      where: {
        id,
      },
      data: {
        deletedAt: new Date(),
      },
    });

    return this.sanitizeUser(deletedUser);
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

    if (!user) {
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
