import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AgentAuthService } from './agent-auth.service';
import { AgentLoginDto } from './dto/agent-login.dto';
import { RotateSecretDto } from './dto/rotate-secret.dto';
import { RecoverSecretDto } from './dto/recover-secret.dto';
import { CompleteRotationDto } from './dto/complete-rotation.dto';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';

@ApiTags('Agent Authentication')
@Controller('agent-auth')
export class AgentAuthController {
  constructor(private readonly agentAuthService: AgentAuthService) {}

  @Post('login')
  @RateLimit({
    name: 'agent-auth-login',
    ipLimit: 60,
    windowMs: 15 * 60 * 1000,
    identifier: {
      field: 'endpointId',
      normalization: 'opaque',
      limit: 20,
      windowMs: 15 * 60 * 1000,
    },
  })
  @ApiOperation({
    summary: 'Authenticate endpoint agent',
  })
  login(
    @Body()
    dto: AgentLoginDto,
  ) {
    return this.agentAuthService.login(dto);
  }

  @Post('rotate-secret')
  @RateLimit({
    name: 'agent-secret-rotate',
    ipLimit: 60,
    windowMs: 15 * 60 * 1000,
    identifier: {
      field: 'operationId',
      normalization: 'opaque',
      limit: 10,
      windowMs: 15 * 60 * 1000,
    },
  })
  @ApiBearerAuth()
  @UseGuards(AgentJwtGuard)
  @ApiOperation({
    summary: 'Rotate endpoint device secret (Agent)',
  })
  rotateSecret(@CurrentUser() agent: any, @Body() dto: RotateSecretDto) {
    return this.agentAuthService.rotateSecret(
      agent.sub,
      dto.operationId,
      dto.currentDeviceSecret,
    );
  }

  @Post('rotate-secret/recover')
  @RateLimit({
    name: 'agent-secret-recover',
    ipLimit: 30,
    windowMs: 15 * 60 * 1000,
    identifier: {
      field: 'endpointId',
      normalization: 'opaque',
      limit: 5,
      windowMs: 15 * 60 * 1000,
    },
  })
  @ApiOperation({ summary: 'Recover a pending agent credential rotation' })
  recoverSecret(@Body() dto: RecoverSecretDto) {
    return this.agentAuthService.recoverSecret(
      dto.endpointId,
      dto.operationId,
      dto.currentDeviceSecret,
    );
  }

  @Post('rotate-secret/complete')
  @RateLimit({
    name: 'agent-secret-rotate-complete',
    ipLimit: 120,
    windowMs: 60 * 60 * 1000,
    identifier: {
      field: 'operationId',
      normalization: 'opaque',
      limit: 60,
      windowMs: 60 * 60 * 1000,
    },
  })
  @ApiBearerAuth()
  @UseGuards(AgentJwtGuard)
  @ApiOperation({ summary: 'Acknowledge durable storage of a rotated secret' })
  completeRotation(
    @CurrentUser() agent: any,
    @Body() dto: CompleteRotationDto,
  ) {
    return this.agentAuthService.completeRotation(agent.sub, dto.operationId);
  }
}
