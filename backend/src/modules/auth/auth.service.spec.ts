import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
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

  it('rejects public registration without creating a user or issuing a token', async () => {
    await expect(authService.register()).rejects.toThrow(ForbiddenException);
    expect(usersService.create).not.toHaveBeenCalled();
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('login should succeed with valid credentials and return user without passwordHash', async () => {
    const userWithHash = {
      id: 'user-1',
      firstName: 'Bob',
      lastName: 'Admin',
      email: 'bob@vorqara.com',
      passwordHash: validPasswordHash,
      role: 'ORG_ADMIN',
      isActive: true,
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
      isActive: true,
    };
    usersService.findByEmail.mockResolvedValue(userWithHash);

    await expect(
      authService.login({
        email: 'bob@vorqara.com',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects inactive users with the same generic login failure', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'bob@vorqara.com',
      passwordHash: validPasswordHash,
      role: 'ORG_ADMIN',
      isActive: false,
    });

    await expect(
      authService.login({
        email: 'bob@vorqara.com',
        password: rawPassword,
      }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('uses the same generic login failure for unknown accounts', async () => {
    usersService.findByEmail.mockResolvedValue(null);

    await expect(
      authService.login({
        email: 'unknown@example.test',
        password: rawPassword,
      }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));
    expect(jwtService.signAsync).not.toHaveBeenCalled();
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
