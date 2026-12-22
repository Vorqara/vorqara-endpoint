import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { EndpointHealthService } from './endpoint-health.service';
import { SubmitHealthDto } from './dto/submit-health.dto';

@ApiTags('Endpoint Health')
@ApiBearerAuth()
@Controller('endpoint-health')
export class EndpointHealthController {
  constructor(
    private readonly endpointHealthService: EndpointHealthService,
  ) {}

  @UseGuards(AgentJwtGuard)
  @Post(':endpointId')
  @ApiOperation({
    summary: 'Submit endpoint health telemetry (Agent)',
  })
  async submitHealth(
    @Param('endpointId')
    endpointId: string,
    @Body()
    dto: SubmitHealthDto,
    @CurrentUser()
    agent: any,
  ) {
    if (agent.sub !== endpointId) {
      throw new ForbiddenException(
        'Agent not authorized to submit health telemetry for another endpoint.',
      );
    }

    return this.endpointHealthService.upsertHealth(
      endpointId,
      agent.organizationId,
      dto,
    );
  }

  @Get(':endpointId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get health and security posture for a specific endpoint (Dashboard)',
  })
  async getHealth(
    @Param('endpointId')
    endpointId: string,
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointHealthService.getHealth(
      endpointId,
      organizationId,
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get all endpoint health records (Dashboard)',
  })
  async getAllHealth(
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointHealthService.getAllHealth(organizationId);
  }
}
