import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';
import { SecurityEvidenceDto } from './dto/recommendations.dto';
import { SecurityIntelligenceService } from './security-intelligence.service';

@ApiTags('Security Intelligence')
@ApiBearerAuth()
@Controller('security-intelligence')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
export class SecurityIntelligenceController {
  constructor(private readonly service: SecurityIntelligenceService) {}

  @Post('recommendations')
  @Permissions(PERMISSIONS.DEVICES_READ)
  recommend(
    @Body() evidence: SecurityEvidenceDto,
    @CurrentOrganizationId() _organizationId: string,
  ) {
    return this.service.recommend(evidence);
  }
}
