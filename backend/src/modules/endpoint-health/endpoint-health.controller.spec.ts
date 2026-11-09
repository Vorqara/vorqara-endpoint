import { Reflector } from '@nestjs/core';
import { EndpointHealthController } from './endpoint-health.controller';
import { EndpointHealthService } from './endpoint-health.service';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';

describe('EndpointHealthController (Registration and Guard Verification)', () => {
  let controller: EndpointHealthController;
  let service: {
    upsertHealth: jest.Mock;
    getHealth: jest.Mock;
    getAllHealth: jest.Mock;
  };
  const reflector = new Reflector();

  beforeEach(() => {
    service = {
      upsertHealth: jest.fn(),
      getHealth: jest.fn(),
      getAllHealth: jest.fn(),
    };
    controller = new EndpointHealthController(
      service as unknown as EndpointHealthService,
    );
  });

  it('submitHealth should be protected by AgentJwtGuard', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      EndpointHealthController.prototype.submitHealth,
    );
    expect(guards).toBeDefined();
    expect(guards).toContain(AgentJwtGuard);
  });

  it('getHealth should be protected by JwtAuthGuard and PermissionsGuard with devices:read', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      EndpointHealthController.prototype.getHealth,
    );
    expect(guards).toBeDefined();
    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(PermissionsGuard);

    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      EndpointHealthController.prototype.getHealth,
    );
    expect(permissions).toContain(PERMISSIONS.DEVICES_READ);
  });

  it('getAllHealth should be protected by JwtAuthGuard and PermissionsGuard with devices:read', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      EndpointHealthController.prototype.getAllHealth,
    );
    expect(guards).toBeDefined();
    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(PermissionsGuard);

    const permissions = reflector.get<string[]>(
      PERMISSIONS_KEY,
      EndpointHealthController.prototype.getAllHealth,
    );
    expect(permissions).toContain(PERMISSIONS.DEVICES_READ);
  });
});
