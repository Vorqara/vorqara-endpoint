import { Injectable, NotFoundException } from '@nestjs/common';
import { CommandStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { CommandResultDto } from './dto/command-result.dto';

@Injectable()
export class EndpointCommandsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  // ------------------------------------------------
  // Queue Command (Dashboard)
  // ------------------------------------------------

  async queueCommand(
    endpointId: string,
    command: string,
    payload?: any,
    createdBy?: string,
  ) {
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id: endpointId },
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
  ) {
    const command = await this.prisma.endpointCommand.findUnique({
      where: { id: commandId },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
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
  ) {
    const command = await this.prisma.endpointCommand.findUnique({
      where: { id: commandId },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
    }

    return this.prisma.endpointCommand.update({
      where: {
        id: commandId,
      },
      data: {
        status: result.success
          ? CommandStatus.COMPLETED
          : CommandStatus.FAILED,

        output: result.output,

        error: result.error,

        exitCode: result.exitCode,

        executedAt: new Date(),
      },
    });
  }

  // ------------------------------------------------
  // Single Command (Dashboard)
  // ------------------------------------------------

  async getCommand(
    commandId: string,
  ) {
    const command = await this.prisma.endpointCommand.findUnique({
      where: {
        id: commandId,
      },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
    }

    return command;
  }
}
