import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { CommandStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { CommandResultDto } from './dto/command-result.dto';

@Injectable()
export class EndpointCommandsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  // ------------------------------------------------
  // Queue Command (Dashboard - Tenant Protected)
  // ------------------------------------------------

  async queueCommand(
    endpointId: string,
    command: string,
    payload?: any,
    createdBy?: string,
    organizationId?: string,
  ) {
    const where: any = { id: endpointId };
    if (organizationId) {
      where.organizationId = organizationId;
    }

    const endpoint = await this.prisma.endpoint.findFirst({
      where,
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    return this.prisma.endpointCommand.create({
      data: {
        endpointId,
        command,
        payload,
        createdBy,
      },
    });
  }

  // ------------------------------------------------
  // Pending Commands (Agent)
  // ------------------------------------------------

  async getPendingCommands(
    endpointId: string,
  ) {
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: endpointId },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    return this.prisma.endpointCommand.findMany({
      where: {
        endpointId,
        status: CommandStatus.PENDING,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  // ------------------------------------------------
  // Running (Agent)
  // ------------------------------------------------

  async markRunning(
    commandId: string,
    agentEndpointId?: string,
  ) {
    const command = await this.prisma.endpointCommand.findUnique({
      where: { id: commandId },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
    }

    if (agentEndpointId && command.endpointId !== agentEndpointId) {
      throw new ForbiddenException('Agent not authorized to update this command.');
    }

    return this.prisma.endpointCommand.update({
      where: {
        id: commandId,
      },
      data: {
        status: CommandStatus.RUNNING,
      },
    });
  }

  // ------------------------------------------------
  // Save Result (Agent)
  // ------------------------------------------------

  async saveCommandResult(
    commandId: string,
    result: CommandResultDto,
    agentEndpointId?: string,
  ) {
    const command = await this.prisma.endpointCommand.findUnique({
      where: { id: commandId },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
    }

    if (agentEndpointId && command.endpointId !== agentEndpointId) {
      throw new ForbiddenException('Agent not authorized to submit result for this command.');
    }

    return this.prisma.endpointCommand.update({
      where: {
        id: commandId,
      },
      data: {
        status: result.success ? CommandStatus.COMPLETED : CommandStatus.FAILED,
        output: result.output,
        error: result.error,
        exitCode: result.exitCode,
        executedAt: new Date(),
      },
    });
  }

  // ------------------------------------------------
  // Single Command (Dashboard - Tenant Protected)
  // ------------------------------------------------

  async getCommand(
    commandId: string,
    organizationId?: string,
  ) {
    const command = await this.prisma.endpointCommand.findUnique({
      where: {
        id: commandId,
      },
      include: {
        endpoint: true,
      },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
    }

    if (organizationId && command.endpoint.organizationId !== organizationId) {
      throw new NotFoundException('Command not found.');
    }

    return command;
  }
}
