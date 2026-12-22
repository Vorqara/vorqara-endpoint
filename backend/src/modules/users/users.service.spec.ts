import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { ConflictException, NotFoundException } from '@nestjs/common';

import { UsersService } from './users.service';
import { PrismaService } from '../../database/prisma.service';

describe('UsersService (Security & Sanitization)', () => {
  let service: UsersService;
  let prisma: {
    $transaction: jest.Mock;
    user: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    role: {
      findFirst: jest.Mock;
    };
    rolePermission: {
      findMany: jest.Mock;
    };
    permission: {
      findMany: jest.Mock;
    };
    securityAuditEvent: {
      create: jest.Mock;
    };
  };

  const rawUser = {
    id: 'user-uuid-1',
    firstName: 'Alice',
    lastName: 'Security',
    email: 'alice@vorqara.com',
    passwordHash: '$2b$12$eX4mpL3H45hV4Lu3N0tExP053d',
    role: 'SECURITY_ADMIN',
    phone: '+1234567890',
    avatarUrl: null,
    isActive: true,
    isEmailVerified: true,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      role: {
        findFirst: jest.fn(),
      },
      rolePermission: {
        findMany: jest.fn(),
      },
      permission: {
        findMany: jest.fn(),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(prisma));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('Password Sanitization', () => {
    it('sanitizeUser should strip passwordHash', () => {
      const sanitized = service.sanitizeUser(rawUser);
      expect(sanitized).toBeDefined();
      expect((sanitized as any).passwordHash).toBeUndefined();
      expect(sanitized.email).toBe(rawUser.email);
    });

    it('create should never return passwordHash', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({ ...rawUser });

      const result = await service.create({
        firstName: 'Alice',
        lastName: 'Security',
        email: 'alice@vorqara.com',
        password: 'SecurePassword123!',
      }, 'admin-1');

      expect((result as any).passwordHash).toBeUndefined();
      expect(result.email).toBe('alice@vorqara.com');
      expect(prisma.user.create).toHaveBeenCalled();
      const auditData = prisma.securityAuditEvent.create.mock.calls[0][0].data;
      expect(JSON.stringify(auditData)).not.toContain('SecurePassword123!');
      expect(auditData).not.toHaveProperty('passwordHash');
    });

    it('findAll should return users without passwordHash', async () => {
      prisma.user.findMany.mockResolvedValue([{ ...rawUser }]);

      const users = await service.findAll();
      expect(users).toHaveLength(1);
      expect((users[0] as any).passwordHash).toBeUndefined();
    });

    it('findOne should return user without passwordHash', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...rawUser });

      const user = await service.findOne('user-uuid-1');
      expect((user as any).passwordHash).toBeUndefined();
      expect(user.id).toBe('user-uuid-1');
    });

    it('findById should return user without passwordHash', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...rawUser });

      const user = await service.findById('user-uuid-1');
      expect((user as any).passwordHash).toBeUndefined();
      expect(user?.id).toBe('user-uuid-1');
    });

    it('findById rejects inactive users for authenticated-session validation', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...rawUser,
        isActive: false,
      });

      await expect(service.findById('user-uuid-1')).resolves.toBeNull();
    });

    it('findById rejects deleted users for authenticated-session validation', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...rawUser,
        deletedAt: new Date(),
      });

      await expect(service.findById('user-uuid-1')).resolves.toBeNull();
    });

    it('remove should soft-delete and return user without passwordHash', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...rawUser });
      prisma.user.update.mockResolvedValue({
        ...rawUser,
        deletedAt: new Date(),
      });

      const user = await service.remove('user-uuid-1', 'admin-1');
      expect((user as any).passwordHash).toBeUndefined();
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-uuid-1' },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
    });
  });

  describe('Password Update Handling', () => {
    it('update should hash new password and never store plaintext or throw on prisma field mismatch', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...rawUser });
      prisma.user.update.mockImplementation(({ data }) =>
        Promise.resolve({
          ...rawUser,
          passwordHash: data.passwordHash,
          firstName: data.firstName || rawUser.firstName,
        }),
      );

      const updated = await service.update('user-uuid-1', {
        password: 'NewStrongPassword456!',
        firstName: 'Alicia',
      }, 'admin-1');

      expect((updated as any).passwordHash).toBeUndefined();
      expect(updated.firstName).toBe('Alicia');

      // Verify update was called with passwordHash, not password
      const updateCall = prisma.user.update.mock.calls[0][0];
      expect(updateCall.data.password).toBeUndefined();
      expect(updateCall.data.passwordHash).toBeDefined();

      // Verify the passwordHash is a valid bcrypt hash
      const isMatch = await bcrypt.compare(
        'NewStrongPassword456!',
        updateCall.data.passwordHash,
      );
      expect(isMatch).toBe(true);
    });
  });
});
