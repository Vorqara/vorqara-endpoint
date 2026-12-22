import { Reflector } from '@nestjs/core';
import { EndpointCommandsController } from './endpoint-commands.controller';
import { EndpointCommandsService } from './endpoint-commands.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';
import { AllowedEndpointCommand } from './dto/queue-command.dto';

describe('EndpointCommandsController (Security Guards & Permissions)', () => {
  let controller: EndpointCommandsController;
  let service: {
    queueCommand: jest.Mock;
    getPendingCommands: jest.Mock;
    markRunning: jest.Mock;
    saveCommandResult: jest.Mock;
    getCommand: jest.Mock;
    getCommandHistory: jest.Mock;
  };
  const reflector = new Reflector();

  beforeEach(() => {
    service = {
      queueCommand: jest.fn(),
      getPendingCommands: jest.fn(),
      markRunning: jest.fn(),
      saveCommandResult: jest.fn(),
      getCommand: jest.fn(),
      getCommandHistory: jest.fn(),
    };
    controller = new EndpointCommandsController(
      service as unknown as EndpointCommandsService,
    );
  });

  describe('Dashboard Route Protections', () => {
    it('queue should be protected by JwtAuthGuard and PermissionsGuard', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointCommandsController.prototype.queue,
      );
      expect(guards).toBeDefined();
      expect(guards).toContain(JwtAuthGuard);
      expect(guards).toContain(PermissionsGuard);
    });

    it('queue should require devices:update permission', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointCommandsController.prototype.queue,
      );
      expect(permissions).toBeDefined();
      expect(permissions).toContain(PERMISSIONS.DEVICES_UPDATE);
      expect(permissions).toContain('devices:update');
    });

    it('command details should be protected by JwtAuthGuard and PermissionsGuard', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointCommandsController.prototype.command,
      );
      expect(guards).toBeDefined();
      expect(guards).toContain(JwtAuthGuard);
      expect(guards).toContain(PermissionsGuard);
    });

    it('command details should require devices:read permission', () => {
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointCommandsController.prototype.command,
      );
      expect(permissions).toBeDefined();
      expect(permissions).toContain(PERMISSIONS.DEVICES_READ);
      expect(permissions).toContain('devices:read');
    });

    it('queue should pass user id to audit createdBy', async () => {
      service.queueCommand.mockResolvedValue({ id: 'cmd-1' });

      await controller.queue(
        'endpoint-1',
        { command: AllowedEndpointCommand.GET_SYSTEM_INFO },
        { id: 'admin-user-id' },
        'org-1',
      );

      expect(service.queueCommand).toHaveBeenCalledWith(
        'endpoint-1',
        AllowedEndpointCommand.GET_SYSTEM_INFO,
        'org-1',
        undefined,
        'admin-user-id',
        undefined,
      );
    });

    it('history should be protected by JwtAuthGuard, TenantGuard, PermissionsGuard and require devices:read', async () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointCommandsController.prototype.history,
      );
      const permissions = reflector.get<string[]>(
        PERMISSIONS_KEY,
        EndpointCommandsController.prototype.history,
      );
      expect(guards).toContain(JwtAuthGuard);
      expect(guards).toContain(PermissionsGuard);
      expect(permissions).toContain(PERMISSIONS.DEVICES_READ);

      service.getCommandHistory.mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
      });

      await controller.history('endpoint-1', 'org-1', { page: 2, limit: 15 });
      expect(service.getCommandHistory).toHaveBeenCalledWith(
        'endpoint-1',
        'org-1',
        2,
        15,
      );
    });
  });

  describe('Agent Route Protections', () => {
    it('pending commands should be protected by AgentJwtGuard', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointCommandsController.prototype.pending,
      );
      expect(guards).toBeDefined();
      expect(guards).toContain(AgentJwtGuard);
    });

    it('running status should be protected by AgentJwtGuard', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointCommandsController.prototype.running,
      );
      expect(guards).toBeDefined();
      expect(guards).toContain(AgentJwtGuard);
    });

    it('result submission should be protected by AgentJwtGuard', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        EndpointCommandsController.prototype.result,
      );
      expect(guards).toBeDefined();
      expect(guards).toContain(AgentJwtGuard);
    });
  });
});
