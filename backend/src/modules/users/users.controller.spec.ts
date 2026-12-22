import { Reflector } from '@nestjs/core';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';

describe('UsersController (Permissions and Security)', () => {
  let controller: UsersController;
  let service: {
    create: jest.Mock;
    findAll: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };
  const reflector = new Reflector();

  beforeEach(() => {
    service = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };
    controller = new UsersController(service as unknown as UsersService);
  });

  it('should have JwtAuthGuard and PermissionsGuard at class level', () => {
    const guards = Reflect.getMetadata('__guards__', UsersController);
    expect(guards).toBeDefined();
    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(RolesGuard);
    expect(guards).toContain(PermissionsGuard);
    expect(reflector.get<string[]>(ROLES_KEY, UsersController)).toContain('SUPER_ADMIN');
  });

  it('create should require users:create permission (colon notation)', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      UsersController.prototype.create,
    );
    expect(permissions).toContain(PERMISSIONS.USERS_CREATE);
    expect(permissions).toContain('users:create');
  });

  it('findAll should require users:read permission (colon notation)', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      UsersController.prototype.findAll,
    );
    expect(permissions).toContain(PERMISSIONS.USERS_READ);
    expect(permissions).toContain('users:read');
  });

  it('findOne should require users:read permission (colon notation)', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      UsersController.prototype.findOne,
    );
    expect(permissions).toContain(PERMISSIONS.USERS_READ);
    expect(permissions).toContain('users:read');
  });

  it('update should require users:update permission (colon notation)', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      UsersController.prototype.update,
    );
    expect(permissions).toContain(PERMISSIONS.USERS_UPDATE);
    expect(permissions).toContain('users:update');
  });

  it('remove should require users:delete permission (colon notation)', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      UsersController.prototype.remove,
    );
    expect(permissions).toContain(PERMISSIONS.USERS_DELETE);
    expect(permissions).toContain('users:delete');
  });
});
