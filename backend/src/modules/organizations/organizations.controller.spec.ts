import { Reflector } from '@nestjs/core';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';

describe('OrganizationsController (Route Protection & Permissions)', () => {
  let controller: OrganizationsController;
  let service: {
    create: jest.Mock;
    findAll: jest.Mock;
  };
  const reflector = new Reflector();

  beforeEach(() => {
    service = {
      create: jest.fn(),
      findAll: jest.fn(),
    };
    controller = new OrganizationsController(service as unknown as OrganizationsService);
  });

  it('should have JwtAuthGuard and PermissionsGuard applied at class level', () => {
    const guards = Reflect.getMetadata('__guards__', OrganizationsController);
    expect(guards).toBeDefined();
    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(PermissionsGuard);
  });

  it('create should require organizations:create permission', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      OrganizationsController.prototype.create,
    );
    expect(permissions).toBeDefined();
    expect(permissions).toContain(PERMISSIONS.ORGANIZATIONS_CREATE);
    expect(permissions).toContain('organizations:create');
  });

  it('findAll should require organizations:read permission', () => {
    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      OrganizationsController.prototype.findAll,
    );
    expect(permissions).toBeDefined();
    expect(permissions).toContain(PERMISSIONS.ORGANIZATIONS_READ);
    expect(permissions).toContain('organizations:read');
  });
});
