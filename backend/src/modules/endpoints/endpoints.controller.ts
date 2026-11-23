import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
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
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { EndpointsService } from './endpoints.service';

import { CreateEndpointDto } from './dto/create-endpoint.dto';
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

  @Post()
  @UseGuards(AgentJwtGuard)
  @ApiOperation({
    summary: 'Register endpoint (Agent)',
  })
  register(
    @Body()
    dto: CreateEndpointDto,
    @CurrentUser()
    agent: any,
  ) {
    return this.endpointsService.register(dto, agent?.organizationId);
  }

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
    if (agent?.sub && agent.sub !== id) {
      throw new ForbiddenException(
        'Agent not authorized to send heartbeat for another endpoint.',
      );
    }

    return this.endpointsService.heartbeat(id, dto);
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
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.dashboardSummary(orgId);
  }

  @Get()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get all endpoints',
  })
  findAll(
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.findAll(orgId);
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
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.findOne(id, orgId);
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
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.update(id, dto, orgId);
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
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.remove(id, orgId);
  }

  @Patch(':id/isolate')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ENDPOINT_ISOLATE)
  @ApiOperation({
    summary: 'Isolate endpoint',
  })
  isolate(
    @Param('id')
    id: string,
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.isolate(id, orgId);
  }

  @Patch(':id/restore')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ENDPOINT_RESTORE)
  @ApiOperation({
    summary: 'Restore endpoint',
  })
  restore(
    @Param('id')
    id: string,
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.restore(id, orgId);
  }

  @Post(':id/revoke-credentials')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_UPDATE)
  @ApiOperation({
    summary: 'Revoke endpoint device credentials (Dashboard)',
  })
  revokeCredentials(
    @Param('id')
    id: string,
    @Headers('x-organization-id') orgId?: string,
  ) {
    return this.endpointsService.revokeCredentials(id, orgId);
  }
}
