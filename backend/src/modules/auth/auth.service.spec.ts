import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';

describe('AuthService (Security & Password Exclusion)', () => {
  let authService: AuthService;
  let usersService: {
    create: jest.Mock;
    findByEmail: jest.Mock;
    findById: jest.Mock;
    getUserPermissions: jest.Mock;
    sanitizeUser: jest.Mock;
  };
  let jwtService: {
    signAsync: jest.Mock;
  };

  const rawPassword = 'StrongPassword123!';
  let validPasswordHash: string;

  beforeAll(async () => {
    validPasswordHash = await bcrypt.hash(rawPassword, 12);
  });

  beforeEach(async () => {
    usersService = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      getUserPermissions: jest.fn().mockResolvedValue(['dashboard:read', 'devices:read']),
      sanitizeUser: jest.fn((u) => {
        if (!u) return u;
        const { passwordHash: _, ...rest } = u;
        return rest;
      }),
    };

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('mock-jwt-token'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: usersService,
        },
        {
          provide: JwtService,
          useValue: jwtService,
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  it('register should return accessToken and user without passwordHash', async () => {
    const safeUser = {
      id: 'user-1',
      firstName: 'Bob',
      lastName: 'Admin',
      email: 'bob@vorqara.com',
      role: 'ORG_ADMIN',
    };
    usersService.create.mockResolvedValue(safeUser);

    const result = await authService.register({
      firstName: 'Bob',
      lastName: 'Admin',
      email: 'bob@vorqara.com',
      password: rawPassword,
    });

    expect(result.accessToken).toBe('mock-jwt-token');
    expect(result.user).toBeDefined();
    expect((result.user as any).passwordHash).toBeUndefined();
    expect(result.user.email).toBe('bob@vorqara.com');
  });

  it('login should succeed with valid credentials and return user without passwordHash', async () => {
    const userWithHash = {
      id: 'user-1',
      firstName: 'Bob',
      lastName: 'Admin',
      email: 'bob@vorqara.com',
      passwordHash: validPasswordHash,
      role: 'ORG_ADMIN',
    };
    usersService.findByEmail.mockResolvedValue(userWithHash);

    const result = await authService.login({
      email: 'bob@vorqara.com',
      password: rawPassword,
    });

    expect(result.accessToken).toBe('mock-jwt-token');
    expect(result.user).toBeDefined();
    expect((result.user as any).passwordHash).toBeUndefined();
  });

  it('login should fail with UnauthorizedException on incorrect password', async () => {
    const userWithHash = {
      id: 'user-1',
      email: 'bob@vorqara.com',
      passwordHash: validPasswordHash,
      role: 'ORG_ADMIN',
    };
    usersService.findByEmail.mockResolvedValue(userWithHash);

    await expect(
      authService.login({
        email: 'bob@vorqara.com',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('getProfile should return user without passwordHash', async () => {
    const safeUser = {
      id: 'user-1',
      email: 'bob@vorqara.com',
      role: 'ORG_ADMIN',
    };
    usersService.findById.mockResolvedValue(safeUser);

    const profile = await authService.getProfile('user-1');
    expect(profile).toBeDefined();
    expect((profile as any).passwordHash).toBeUndefined();
  });
});
