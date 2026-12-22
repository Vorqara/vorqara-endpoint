import { Reflector } from '@nestjs/core';

import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import {
  InvitationAcceptanceController,
  InvitationsController,
} from './invitations.controller';

describe('InvitationsController authorization', () => {
  const reflector = new Reflector();

  it('protects organization invitation routes with authentication, tenant, and permission guards', () => {
    const guards = Reflect.getMetadata('__guards__', InvitationsController);

    expect(guards).toEqual(
      expect.arrayContaining([JwtAuthGuard, TenantGuard, PermissionsGuard]),
    );

    for (const method of ['issue', 'list', 'revoke'] as const) {
      expect(
        reflector.get<string[]>(
          PERMISSIONS_KEY,
          InvitationsController.prototype[method],
        ),
      ).toContain(PERMISSIONS.USERS_CREATE);
    }
  });

  it('keeps acceptance public while making no public issuance route', () => {
    expect(
      Reflect.getMetadata('__guards__', InvitationAcceptanceController),
    ).toBeUndefined();
  });
});
