import { Reflector } from '@nestjs/core';
import { EndpointsController } from './endpoints.controller';
import { EndpointsService } from './endpoints.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';

describe('EndpointsController (Permissions and Agent Guards)', () => {
  let controller: EndpointsController;
  let service: {
    heartbeat: jest.Mock;
    dashboardSummary: jest.Mock;
    findAll: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    isolate: jest.Mock;
    restore: jest.Mock;
    revokeCredentials: jest.Mock;
  };
  const reflector = new Reflector();

  beforeEach(() => {
    service = {
      heartbeat: jest.fn(),
      dashboardSummary: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
      isolate: jest.fn(),
      restore: jest.fn(),
      revokeCredentials: jest.fn(),
    };
    controller = new EndpointsController(
      service as unknown as EndpointsService,
    );
  });

  describe('Agent Endpoints', () => {
    it('heartbeat should be guarded with AgentJwtGuard', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointsController.prototype.heartbeat,
      );
      expect(guards).toContain(AgentJwtGuard);
    });
  });

  describe('Dashboard Endpoints', () => {
    it('dashboardSummary should require devices:read', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointsController.prototype.dashboardSummary,
      );
      expect(permissions).toContain(PERMISSIONS.DEVICES_READ);
    });

    it('findAll should require devices:read', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointsController.prototype.findAll,
      );
      expect(permissions).toContain(PERMISSIONS.DEVICES_READ);
    });

    it('isolate should require endpoint:isolate', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointsController.prototype.isolate,
      );
      expect(permissions).toContain(PERMISSIONS.ENDPOINT_ISOLATE);
    });

    it('restore should require endpoint:restore', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointsController.prototype.restore,
      );
      expect(permissions).toContain(PERMISSIONS.ENDPOINT_RESTORE);
    });

    it('credential revocation should require devices:delete', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointsController.prototype.revokeCredentials,
      );
      expect(permissions).toEqual([PERMISSIONS.DEVICES_DELETE]);
    });
  });
});
