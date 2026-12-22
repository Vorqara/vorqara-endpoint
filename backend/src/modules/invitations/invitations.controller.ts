import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { InvitationsService } from './invitations.service';
import type { InvitationActor } from './invitations.service';

@ApiTags('Invitations')
@Controller('organizations/:orgId/invitations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post()
  @Permissions(PERMISSIONS.USERS_CREATE)
  @ApiOperation({ summary: 'Issue a dashboard-user invitation' })
  issue(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() actor: InvitationActor,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.invitationsService.issue(organizationId, actor, dto);
  }

  @Get()
  @Permissions(PERMISSIONS.USERS_CREATE)
  @ApiOperation({ summary: 'List organization invitations' })
  list(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() actor: InvitationActor,
  ) {
    return this.invitationsService.list(organizationId, actor);
  }

  @Post(':invitationId/revoke')
  @Permissions(PERMISSIONS.USERS_CREATE)
  @ApiOperation({ summary: 'Revoke a pending invitation' })
  revoke(
    @CurrentOrganizationId() organizationId: string,
    @Param('invitationId') invitationId: string,
    @CurrentUser() actor: InvitationActor,
  ) {
    return this.invitationsService.revoke(organizationId, invitationId, actor);
  }
}

@ApiTags('Invitations')
@Controller('invitations')
export class InvitationAcceptanceController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post('accept')
  @RateLimit({
    name: 'invitation-accept',
    ipLimit: 30,
    windowMs: 15 * 60 * 1000,
    identifier: {
      field: 'token',
      normalization: 'opaque',
      limit: 5,
      windowMs: 15 * 60 * 1000,
    },
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a dashboard-user invitation' })
  accept(@Body() dto: AcceptInvitationDto) {
    return this.invitationsService.accept(dto);
  }
}
