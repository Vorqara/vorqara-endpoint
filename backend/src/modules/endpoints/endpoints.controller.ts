import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { EndpointsService } from './endpoints.service';

import { UpdateEndpointDto } from './dto/update-endpoint.dto';
import { HeartbeatDto } from './dto/heartbeat.dto';

@ApiTags('Endpoints')
@ApiBearerAuth()
@Controller('endpoints')
export class EndpointsController {
  constructor(
    private readonly endpointsService: EndpointsService,
  ) {}

  /*
   |--------------------------------------------------------------------------
   | Agent APIs
   |--------------------------------------------------------------------------
   */

  @Post(':id/heartbeat')
  @UseGuards(AgentJwtGuard)
  @ApiOperation({
    summary: 'Endpoint heartbeat (Agent)',
  })
  heartbeat(
    @Param('id')
    id: string,
    @Body()
    dto: HeartbeatDto,
    @CurrentUser()
    agent: any,
  ) {
    if (agent.sub !== id) {
      throw new ForbiddenException(
        'Agent not authorized to send heartbeat for another endpoint.',
      );
    }

    return this.endpointsService.heartbeat(id, agent.organizationId, dto);
  }

  /*
   |--------------------------------------------------------------------------
   | Dashboard APIs (Tenant Protected)
   |--------------------------------------------------------------------------
   */

  @Get('dashboard/summary')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Dashboard Summary',
  })
  dashboardSummary(
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointsService.dashboardSummary(organizationId);
  }

  @Get()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get all endpoints',
  })
  findAll(
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointsService.findAll(organizationId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get endpoint by ID',
  })
  findOne(
    @Param('id')
    id: string,
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointsService.findOne(id, organizationId);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_UPDATE)
  @ApiOperation({
    summary: 'Update endpoint',
  })
  update(
    @Param('id')
    id: string,
    @Body()
    dto: UpdateEndpointDto,
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() user: any,
  ) {
    return this.endpointsService.update(id, dto, organizationId, user.id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_DELETE)
  @ApiOperation({
    summary: 'Delete endpoint',
  })
  remove(
    @Param('id')
    id: string,
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() user: any,
  ) {
    return this.endpointsService.remove(id, organizationId, user.id);
  }

  @Patch(':id/isolate')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ENDPOINT_ISOLATE)
  @ApiOperation({
    summary: 'Unsupported until agent-side network isolation is implemented',
  })
  isolate(
    @Param('id')
    id: string,
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() user: any,
  ) {
    return this.endpointsService.isolate(id, organizationId, user.id);
  }

  @Patch(':id/restore')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ENDPOINT_RESTORE)
  @ApiOperation({
    summary: 'Unsupported until agent-side network isolation is implemented',
  })
  restore(
    @Param('id')
    id: string,
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() user: any,
  ) {
    return this.endpointsService.restore(id, organizationId, user.id);
  }

  @Post(':id/revoke-credentials')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_DELETE)
  @ApiOperation({
    summary: 'Revoke endpoint device credentials (Dashboard)',
  })
  revokeCredentials(
    @Param('id')
    id: string,
    @CurrentOrganizationId() organizationId: string,
    @CurrentUser() user: any,
  ) {
    return this.endpointsService.revokeCredentials(id, organizationId, user.id);
  }
}
