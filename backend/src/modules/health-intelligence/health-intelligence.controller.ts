import {
  Body,
  Controller,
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
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { HealthIntelligenceService } from './health-intelligence.service';
import { CalculateHealthDto } from './dto/calculate-health.dto';

@ApiTags('Health Intelligence')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('health-intelligence')
export class HealthIntelligenceController {
  constructor(
    private readonly healthService: HealthIntelligenceService,
  ) {}

  @Post('calculate')
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Calculate health score, security score and remediation recommendations',
  })
  calculate(
    @Body()
    body: CalculateHealthDto,
  ) {
    return this.healthService.calculateHealth(body);
  }
}
