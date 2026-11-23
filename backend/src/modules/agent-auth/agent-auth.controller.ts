import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AgentAuthService } from './agent-auth.service';
import { AgentLoginDto } from './dto/agent-login.dto';
import { RotateSecretDto } from './dto/rotate-secret.dto';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Agent Authentication')
@Controller('agent-auth')
export class AgentAuthController {
  constructor(
    private readonly agentAuthService: AgentAuthService,
  ) {}

  @Post('login')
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
  @ApiBearerAuth()
  @UseGuards(AgentJwtGuard)
  @ApiOperation({
    summary: 'Rotate endpoint device secret (Agent)',
  })
  rotateSecret(
    @CurrentUser() agent: any,
    @Body() dto: RotateSecretDto,
  ) {
    return this.agentAuthService.rotateSecret(
      agent.sub,
      dto.currentDeviceSecret,
    );
  }
}
