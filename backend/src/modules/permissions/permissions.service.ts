import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SecurityAuditOutcome } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';

import { CreatePermissionDto } from './dto/create-permission.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';

@Injectable()
export class PermissionsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async create(
    dto: CreatePermissionDto,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.permission.findUnique({
        where: { name: dto.name },
      });

      if (exists) {
        throw new ConflictException('Permission already exists.');
      }

      const permission = await tx.permission.create({ data: dto });
      await recordSecurityAuditEvent(tx, {
        actorId,
        actorType: 'USER',
        eventType: 'PERMISSION_CREATED',
        targetType: 'PERMISSION',
        targetId: permission.id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });
      return permission;
    });
  }

  async findAll() {
    return this.prisma.permission.findMany({
      orderBy: {
        name: 'asc',
      },
    });
  }

  async findOne(id: string) {
    const permission =
      await this.prisma.permission.findUnique({
        where: {
          id,
        },
      });

    if (!permission) {
      throw new NotFoundException(
        'Permission not found.',
      );
    }

    return permission;
  }

  async update(
    id: string,
    dto: UpdatePermissionDto,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.permission.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) {
        throw new NotFoundException('Permission not found.');
      }

      const permission = await tx.permission.update({
        where: { id },
        data: dto,
      });
      await recordSecurityAuditEvent(tx, {
        actorId,
        actorType: 'USER',
        eventType: 'PERMISSION_UPDATED',
        targetType: 'PERMISSION',
        targetId: id,
        outcome: SecurityAuditOutcome.SUCCESS,
        details: { fields: Object.keys(dto) },
      });
      return permission;
    });
  }

  async remove(id: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.permission.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) {
        throw new NotFoundException('Permission not found.');
      }

      const permission = await tx.permission.delete({ where: { id } });
      await recordSecurityAuditEvent(tx, {
        actorId,
        actorType: 'USER',
        eventType: 'PERMISSION_DELETED',
        targetType: 'PERMISSION',
        targetId: id,
        outcome: SecurityAuditOutcome.SUCCESS,
      });
      return permission;
    });
  }
}