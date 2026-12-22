import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { ListSecurityAuditQueryDto } from './dto/list-security-audit-query.dto';
import { SecurityAuditService } from './security-audit.service';

@ApiTags('Security Audit')
@ApiBearerAuth()
@Controller('security-audit')
export class SecurityAuditController {
  constructor(private readonly securityAuditService: SecurityAuditService) {}

  @Get()
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.SECURITY_AUDIT_READ)
  @ApiOperation({ summary: 'List security audit events for the selected organization' })
  listOrganizationEvents(
    @CurrentOrganizationId() organizationId: string,
    @Query() query: ListSecurityAuditQueryDto,
  ) {
    return this.securityAuditService.listOrganizationEvents(
      organizationId,
      query.limit ?? 50,
    );
  }

  @Get('system')
  @UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
  @Roles('SUPER_ADMIN')
  @Permissions(PERMISSIONS.SECURITY_AUDIT_READ)
  @ApiOperation({ summary: 'List system-level security audit events' })
  listSystemEvents(@Query() query: ListSecurityAuditQueryDto) {
    return this.securityAuditService.listSystemEvents(query.limit ?? 50);
  }
}
