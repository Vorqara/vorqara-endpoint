import { ServiceUnavailableException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { AuthController } from '../auth/auth.controller';
import { InvitationsController } from '../invitations/invitations.controller';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  it('returns liveness without invoking database readiness', () => {
    const healthService = {
      isDatabaseReady: jest.fn(),
    } as unknown as HealthService;
    const controller = new HealthController(healthService);

    expect(controller.live()).toEqual({ status: 'ok' });
    expect(healthService.isDatabaseReady).not.toHaveBeenCalled();
  });

  it('returns ready when the database check succeeds', async () => {
    const healthService = {
      isDatabaseReady: jest.fn().mockResolvedValue(true),
    } as unknown as HealthService;
    const controller = new HealthController(healthService);

    await expect(controller.ready()).resolves.toEqual({ status: 'ready' });
  });

  it('returns a generic 503 without leaking readiness failure details', async () => {
    const healthService = {
      isDatabaseReady: jest.fn().mockResolvedValue(false),
    } as unknown as HealthService;
    const controller = new HealthController(healthService);

    let response: unknown;
    try {
      await controller.ready();
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      response = (error as ServiceUnavailableException).getResponse();
    }

    expect(response).toEqual({ status: 'unavailable' });
    expect(JSON.stringify(response)).not.toContain('database');
    expect(JSON.stringify(response)).not.toContain('private');
  });

  it('keeps health routes public and existing protected routes guarded', () => {
    expect(Reflect.getMetadata(PATH_METADATA, HealthController)).toBe('health');
    expect(
      Reflect.getMetadata(PATH_METADATA, HealthController.prototype.live),
    ).toBe('live');
    expect(
      Reflect.getMetadata(PATH_METADATA, HealthController.prototype.ready),
    ).toBe('ready');
    expect(Reflect.getMetadata('__guards__', HealthController)).toBeUndefined();
    expect(
      Reflect.getMetadata('__guards__', HealthController.prototype.live),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata('__guards__', HealthController.prototype.ready),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata('__guards__', AuthController.prototype.getProfile),
    ).toContain(JwtAuthGuard);
    expect(Reflect.getMetadata('__guards__', InvitationsController)).toEqual(
      expect.arrayContaining([JwtAuthGuard, TenantGuard, PermissionsGuard]),
    );
  });
});
