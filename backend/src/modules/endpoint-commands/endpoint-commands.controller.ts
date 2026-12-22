import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentOrganizationId } from '../../common/decorators/current-organization-id.decorator';
import { AgentJwtGuard } from '../../common/guards/agent-jwt.guard';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

import { EndpointCommandsService } from './endpoint-commands.service';
import { CommandResultDto } from './dto/command-result.dto';
import { ListEndpointCommandsQueryDto } from './dto/list-endpoint-commands-query.dto';
import { QueueCommandDto } from './dto/queue-command.dto';

@ApiTags('Endpoint Commands')
@ApiBearerAuth()
@Controller('endpoint-commands')
export class EndpointCommandsController {
  constructor(
    private readonly endpointCommandsService: EndpointCommandsService,
  ) {}

  // ------------------------------------------------
  // Dashboard queues command (Tenant Protected)
  // ------------------------------------------------

  @Post(':endpointId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_UPDATE)
  @ApiOperation({
    summary: 'Queue a validated command for an endpoint (Authorized Dashboard)',
  })
  async queue(
    @Param('endpointId') endpointId: string,
    @Body() dto: QueueCommandDto,
    @CurrentUser() user: any,
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointCommandsService.queueCommand(
      endpointId,
      dto.command,
      organizationId,
      dto.payload,
      user?.id,
      dto.operationId,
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
    @CurrentUser() agent: any,
  ) {
    if (agent.sub !== endpointId) {
      throw new ForbiddenException(
        'Agent not authorized to fetch commands for another endpoint.',
      );
    }

    return this.endpointCommandsService.getPendingCommands(
      endpointId,
      agent.organizationId,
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
    @CurrentUser() agent: any,
  ) {
    return this.endpointCommandsService.markRunning(
      commandId,
      agent.sub,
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
    dto: CommandResultDto,
    @CurrentUser() agent: any,
  ) {
    return this.endpointCommandsService.saveCommandResult(
      commandId,
      dto,
      agent.sub,
    );
  }

  // ------------------------------------------------
  // Dashboard fetches single command
  // ------------------------------------------------

  @Get('command/:commandId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'Get details of a specific command (Dashboard)',
  })
  async command(
    @Param('commandId') commandId: string,
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.endpointCommandsService.getCommand(commandId, organizationId);
  }

  // ------------------------------------------------
  // Dashboard lists paginated command history (Tenant Protected)
  // ------------------------------------------------

  @Get(':endpointId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.DEVICES_READ)
  @ApiOperation({
    summary: 'List command history for an endpoint (Dashboard)',
  })
  async history(
    @Param('endpointId') endpointId: string,
    @CurrentOrganizationId() organizationId: string,
    @Query() query: ListEndpointCommandsQueryDto,
  ) {
    return this.endpointCommandsService.getCommandHistory(
      endpointId,
      organizationId,
      query.page ?? 1,
      query.limit ?? 20,
    );
  }
}
