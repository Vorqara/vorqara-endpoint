import {
  Body,
  Controller,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { EndpointCommandsService } from './endpoint-commands.service';
import { CommandResultDto } from './dto/command-result.dto';
import { QueueCommandDto } from './dto/queue-command.dto';

@ApiTags('Endpoint Commands')
@ApiBearerAuth()
@Controller('endpoint-commands')
export class EndpointCommandsController {
  constructor(
    private readonly endpointCommandsService: EndpointCommandsService,
  ) {}

  // ------------------------------------------------
  // Dashboard queues command
  // ------------------------------------------------

  @Post(':endpointId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_UPDATE)
  @ApiOperation({
    summary: 'Queue a validated command for an endpoint (Authorized Dashboard)',
  })
  async queue(
    @Param('endpointId') endpointId: string,
    @Body() dto: QueueCommandDto,
    @CurrentUser() user: any,
  ) {
    return this.endpointCommandsService.queueCommand(
      endpointId,
      dto.command,
      dto.payload,
      user?.id,
    );
  }

  // ------------------------------------------------
  // Agent fetches pending commands
  // ------------------------------------------------

  @UseGuards(AgentJwtGuard)
  @Get(':endpointId/pending')
  @ApiOperation({
    summary: 'Fetch pending commands for this endpoint (Agent)',
  })
  async pending(
    @Param('endpointId')
    endpointId: string,
  ) {
    return this.endpointCommandsService.getPendingCommands(
      endpointId,
    );
  }

  // ------------------------------------------------
  // Agent marks command running
  // ------------------------------------------------

  @UseGuards(AgentJwtGuard)
  @Patch(':commandId/running')
  @ApiOperation({
    summary: 'Mark command as RUNNING (Agent)',
  })
  async running(
    @Param('commandId')
    commandId: string,
  ) {
    return this.endpointCommandsService.markRunning(
      commandId,
    );
  }

  // ------------------------------------------------
  // Agent submits result
  // ------------------------------------------------

  @UseGuards(AgentJwtGuard)
  @Post(':commandId/result')
  @ApiOperation({
    summary: 'Submit command execution result (Agent)',
  })
  async result(
    @Param('commandId')
    commandId: string,

    @Body()
    body: CommandResultDto,
  ) {
    return this.endpointCommandsService.saveCommandResult(
      commandId,
      body,
    );
  }

  // ------------------------------------------------
  // Dashboard gets command details
  // ------------------------------------------------

  @Get('command/:commandId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get command execution details (Authorized Dashboard)',
  })
  async command(
    @Param('commandId')
    commandId: string,
  ) {
    return this.endpointCommandsService.getCommand(
      commandId,
    );
  }
}
