import {
  Body,
  Controller,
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
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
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
  ) {
    return this.endpointHealthService.upsertHealth(
      endpointId,
      dto,
    );
  }

  @Get(':endpointId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get health and security posture for a specific endpoint (Dashboard)',
  })
  async getHealth(
    @Param('endpointId')
    endpointId: string,
  ) {
    return this.endpointHealthService.getHealth(
      endpointId,
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get all endpoint health records (Dashboard)',
  })
  async getAllHealth() {
    return this.endpointHealthService.getAllHealth();
  }
}
