import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { EnrollmentTokensService } from './enrollment-tokens.service';
import { CreateEnrollmentTokenDto } from './dto/create-enrollment-token.dto';
import { EnrollEndpointDto } from './dto/enroll-endpoint.dto';

@ApiTags('Enrollment & Device Provisioning')
@Controller()
export class EnrollmentTokensController {
  constructor(
    private readonly enrollmentTokensService: EnrollmentTokensService,
  ) {}

  // --------------------------------------------------------------------------
  // Dashboard Organization APIs (Tenant Protected)
  // --------------------------------------------------------------------------

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_CREATE)
  @ApiOperation({
    summary:
      'Generate a new cryptographically secure enrollment token for an organization',
  })
  @Post('organizations/:orgId/enrollment-tokens')
  createToken(
    @CurrentOrganizationId() organizationId: string,
    @Body() dto: CreateEnrollmentTokenDto,
    @CurrentUser() user: any,
  ) {
    return this.enrollmentTokensService.createToken(
      organizationId,
      dto,
      user?.id,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'List all enrollment tokens for an organization',
  })
  @Get('organizations/:orgId/enrollment-tokens')
  listTokens(@CurrentOrganizationId() organizationId: string) {
    return this.enrollmentTokensService.listTokens(organizationId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_DELETE)
  @ApiOperation({
    summary: 'Revoke an active enrollment token',
  })
  @Delete('organizations/:orgId/enrollment-tokens/:tokenId')
  revokeToken(
    @CurrentOrganizationId() organizationId: string,
    @Param('tokenId') tokenId: string,
    @CurrentUser() user: any,
  ) {
    return this.enrollmentTokensService.revokeToken(
      organizationId,
      tokenId,
      user.id,
    );
  }

  // --------------------------------------------------------------------------
  // Public Agent Enrollment API
  // --------------------------------------------------------------------------

  @ApiOperation({
    summary:
      'Enroll Windows endpoint device into organization using enrollment token',
  })
  @RateLimit({
    name: 'agent-enroll',
    ipLimit: 30,
    windowMs: 10 * 60 * 1000,
    identifier: {
      field: 'enrollmentToken',
      normalization: 'opaque',
      limit: 5,
      windowMs: 10 * 60 * 1000,
    },
  })
  @Post('agent/enroll')
  enroll(@Body() dto: EnrollEndpointDto) {
    return this.enrollmentTokensService.enrollEndpoint(dto);
  }
}
