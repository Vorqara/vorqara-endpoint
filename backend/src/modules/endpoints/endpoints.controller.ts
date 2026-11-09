import {
  Body,
  Controller,
  Delete,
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
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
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
  ) {
    return this.endpointsService.register(dto);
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
  ) {
    return this.endpointsService.heartbeat(id, dto);
  }

  /*
   |--------------------------------------------------------------------------
   | Dashboard APIs
   |--------------------------------------------------------------------------
   */

  @Get('dashboard/summary')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Dashboard Summary',
  })
  dashboardSummary() {
    return this.endpointsService.dashboardSummary();
  }

  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get all endpoints',
  })
  findAll() {
    return this.endpointsService.findAll();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get endpoint by ID',
  })
  findOne(
    @Param('id')
    id: string,
  ) {
    return this.endpointsService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_UPDATE)
  @ApiOperation({
    summary: 'Update endpoint',
  })
  update(
    @Param('id')
    id: string,
    @Body()
    dto: UpdateEndpointDto,
  ) {
    return this.endpointsService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_DELETE)
  @ApiOperation({
    summary: 'Delete endpoint',
  })
  remove(
    @Param('id')
    id: string,
  ) {
    return this.endpointsService.remove(id);
  }

  @Post(':id/isolate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ENDPOINT_ISOLATE)
  @ApiOperation({
    summary: 'Isolate endpoint',
  })
  isolate(
    @Param('id')
    id: string,
  ) {
    return this.endpointsService.isolate(id);
  }

  @Post(':id/restore')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.ENDPOINT_RESTORE)
  @ApiOperation({
    summary: 'Restore endpoint',
  })
  restore(
    @Param('id')
    id: string,
  ) {
    return this.endpointsService.restore(id);
  }
}
