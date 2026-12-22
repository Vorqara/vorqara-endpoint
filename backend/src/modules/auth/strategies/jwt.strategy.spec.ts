import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let usersService: {
    findById: jest.Mock;
    getUserPermissions: jest.Mock;
  };

  beforeEach(() => {
    usersService = {
      findById: jest.fn(),
      getUserPermissions: jest.fn().mockResolvedValue(['dashboard:read']),
    };

    strategy = new JwtStrategy(
      {
        getOrThrow: jest.fn().mockReturnValue('test-jwt-secret'),
      } as unknown as ConfigService,
      usersService as unknown as UsersService,
    );
  });

  it('loads current user state and permissions instead of trusting JWT claims', async () => {
    usersService.findById.mockResolvedValue({
      id: 'user-1',
      email: 'current@example.test',
      role: 'VIEWER',
      isActive: true,
    });

    await expect(
      strategy.validate({
        sub: 'user-1',
        email: 'stale@example.test',
        role: 'SUPER_ADMIN',
        permissions: ['users:delete'],
      }),
    ).resolves.toEqual({
      id: 'user-1',
      email: 'current@example.test',
      role: 'VIEWER',
      permissions: ['dashboard:read'],
    });
    expect(usersService.findById).toHaveBeenCalledWith('user-1');
    expect(usersService.getUserPermissions).toHaveBeenCalledWith('user-1');
  });

  it.each([
    ['deactivated', null],
    ['deleted', null],
  ])('rejects a JWT when its user is %s', async (_state, user) => {
    usersService.findById.mockResolvedValue(user);

    await expect(strategy.validate({ sub: 'user-1' })).resolves.toBeNull();
    expect(usersService.getUserPermissions).not.toHaveBeenCalled();
  });

  it('keeps agent tokens outside the dashboard-user strategy', async () => {
    await expect(
      strategy.validate({ sub: 'endpoint-1', type: 'agent' }),
    ).resolves.toBeNull();
    expect(usersService.findById).not.toHaveBeenCalled();
  });
});
