import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CommandStatus,
  EndpointStatus,
  Prisma,
  SecurityAuditOutcome,
} from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { recordSecurityAuditEvent } from '../security-audit/security-audit.service';
import { CommandResultDto } from './dto/command-result.dto';
import { ENDPOINT_PUBLIC_SELECT } from '../endpoints/endpoint-public.select';
import { AllowedEndpointCommand } from './dto/queue-command.dto';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasUnsupportedStatusMarker(value: unknown): boolean {
  return (
    isRecord(value) &&
    'status' in value &&
    value.status === CommandStatus.UNSUPPORTED
  );
}

function isAllowedEndpointCommand(command: string): boolean {
  return Object.values(AllowedEndpointCommand).some(
    (allowedCommand) => String(allowedCommand) === command,
  );
}

function validateCommandPayload(
  command: string,
  payload: Prisma.InputJsonObject | undefined,
): void {
  if (
    command === AllowedEndpointCommand.GET_SYSTEM_INFO ||
    command === AllowedEndpointCommand.PROCESS_LIST
  ) {
    if (payload && Object.keys(payload).length > 0) {
      throw new BadRequestException(
        `${command} does not accept a payload.`,
      );
    }
  }

  if (command === AllowedEndpointCommand.PROCESS_TERMINATE) {
    if (
      !payload ||
      Object.keys(payload).length !== 1 ||
      !Object.prototype.hasOwnProperty.call(payload, 'pid')
    ) {
      throw new BadRequestException(
        'process.terminate requires only a positive integer pid.',
      );
    }
    const pid = payload?.pid;
    if (!Number.isInteger(pid) || Number(pid) < 1 || Number(pid) > 4_294_967_295) {
      throw new BadRequestException(
        'process.terminate requires a positive integer pid.',
      );
    }
  }

  if (command === AllowedEndpointCommand.POWERSHELL_RUN) {
    const allowedOperations = new Set([
      'GET_WINDOWS_VERSION',
      'GET_LAST_BOOT_TIME',
      'GET_MP_COMPUTER_STATUS',
    ]);
    if (
      !payload ||
      Object.keys(payload).length !== 1 ||
      !Object.prototype.hasOwnProperty.call(payload, 'operation') ||
      typeof payload.operation !== 'string' ||
      !allowedOperations.has(payload.operation)
    ) {
      throw new BadRequestException(
        'powershell.run requires a supported allowlisted operation.',
      );
    }
  }
}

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
    organizationId: string,
    payload: Prisma.InputJsonObject | undefined,
    createdBy: string,
    operationId?: string,
  ) {
    if (!isAllowedEndpointCommand(command)) {
      throw new BadRequestException('This endpoint command is not supported.');
    }
    validateCommandPayload(command, payload);

    return this.prisma.$transaction(async (tx) => {
      const endpoint = await tx.endpoint.findFirst({
        where: {
          id: endpointId,
          organizationId,
          credentialRevokedAt: null,
          status: { not: EndpointStatus.RETIRED },
        },
        select: { id: true },
      });

      if (!endpoint) {
        throw new NotFoundException('Endpoint not found.');
      }

      if (operationId) {
        const existing = await tx.endpointCommand.findUnique({
          where: {
            endpointId_operationId: {
              endpointId,
              operationId,
            },
          },
        });
        if (existing) {
          return existing;
        }
      }

      const queuedCommand = await tx.endpointCommand.create({
        data: {
          endpointId,
          command,
          payload,
          createdBy,
          operationId,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });
      await recordSecurityAuditEvent(tx, {
        organizationId,
        actorId: createdBy,
        actorType: 'USER',
        eventType: 'ENDPOINT_COMMAND_QUEUED',
        targetType: 'ENDPOINT_COMMAND',
        targetId: queuedCommand.id,
        outcome: SecurityAuditOutcome.SUCCESS,
        details: { command },
      });
      return queuedCommand;
    });
  }

  // ------------------------------------------------
  // Pending Commands (Agent)
  // ------------------------------------------------

  async getPendingCommands(
    endpointId: string,
    organizationId: string,
  ) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: endpointId,
        organizationId,
        credentialRevokedAt: null,
        status: { not: EndpointStatus.RETIRED },
      },
      select: { id: true },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    return this.prisma.endpointCommand.findMany({
      where: {
        endpointId,
        status: CommandStatus.PENDING,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  // ------------------------------------------------
  // Running (Agent)
  // ------------------------------------------------

  async markRunning(commandId: string, agentEndpointId: string) {
    return this.prisma.$transaction(async (tx) => {
      const command = await tx.endpointCommand.findUnique({
        where: { id: commandId },
        include: {
          endpoint: {
            select: {
              organizationId: true,
              status: true,
              credentialRevokedAt: true,
            },
          },
        },
      });

      if (!command) {
        throw new NotFoundException('Command not found.');
      }

      if (command.endpointId !== agentEndpointId) {
        throw new ForbiddenException('Agent not authorized to update this command.');
      }
      if (
        command.endpoint.status === EndpointStatus.RETIRED ||
        command.endpoint.credentialRevokedAt !== null
      ) {
        throw new ForbiddenException('Endpoint credentials are revoked.');
      }

      if (command.status !== CommandStatus.PENDING) {
        throw new ConflictException(
          'Only pending commands can transition to running.',
        );
      }
      if (command.expiresAt && command.expiresAt <= new Date()) {
        await tx.endpointCommand.update({
          where: { id: commandId },
          data: { status: CommandStatus.FAILED, error: 'Command expired before execution.' },
        });
        throw new ConflictException('Command expired and can no longer run.');
      }

      const update = await tx.endpointCommand.updateMany({
        where: {
          id: commandId,
          endpointId: agentEndpointId,
          status: CommandStatus.PENDING,
        },
        data: { status: CommandStatus.RUNNING },
      });

      if (update.count !== 1) {
        throw new ConflictException(
          'Command is no longer pending and cannot transition to running.',
        );
      }

      await recordSecurityAuditEvent(tx, {
        organizationId: command.endpoint.organizationId,
        actorId: agentEndpointId,
        actorType: 'ENDPOINT',
        eventType: 'ENDPOINT_COMMAND_STARTED',
        targetType: 'ENDPOINT_COMMAND',
        targetId: commandId,
        outcome: SecurityAuditOutcome.SUCCESS,
      });

      const updatedCommand = await tx.endpointCommand.findUnique({
        where: { id: commandId },
      });

      if (!updatedCommand) {
        throw new NotFoundException('Command not found.');
      }

      return updatedCommand;
    });
  }

  // ------------------------------------------------
  // Save Result (Agent)
  // ------------------------------------------------

  async saveCommandResult(
    commandId: string,
    result: CommandResultDto,
    agentEndpointId: string,
  ) {
    if (result.unsupported && result.success) {
      throw new BadRequestException(
        'An unsupported command cannot be reported as successful.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const command = await tx.endpointCommand.findUnique({
        where: { id: commandId },
        include: {
          endpoint: {
            select: {
              organizationId: true,
              status: true,
              credentialRevokedAt: true,
            },
          },
        },
      });

      if (!command) {
        throw new NotFoundException('Command not found.');
      }

      if (command.endpointId !== agentEndpointId) {
        throw new ForbiddenException('Agent not authorized to submit result for this command.');
      }
      if (
        command.endpoint.status === EndpointStatus.RETIRED ||
        command.endpoint.credentialRevokedAt !== null
      ) {
        throw new ForbiddenException('Endpoint credentials are revoked.');
      }

      if (command.status !== CommandStatus.RUNNING) {
        throw new ConflictException(
          'Only running commands can accept a result.',
        );
      }
      if (command.expiresAt && command.expiresAt <= new Date()) {
        throw new ConflictException('Command expired before result reporting.');
      }

      const status = this.validateResult(command.command, result);
      const update = await tx.endpointCommand.updateMany({
        where: {
          id: commandId,
          endpointId: agentEndpointId,
          status: CommandStatus.RUNNING,
        },
        data: {
          status,
          output: result.output,
          error: result.error,
          exitCode: result.exitCode,
          executedAt: new Date(),
        },
      });

      if (update.count !== 1) {
        throw new ConflictException(
          'Command is no longer running and cannot accept a result.',
        );
      }

      await recordSecurityAuditEvent(tx, {
        organizationId: command.endpoint.organizationId,
        actorId: agentEndpointId,
        actorType: 'ENDPOINT',
        eventType: 'ENDPOINT_COMMAND_RESULT_REPORTED',
        targetType: 'ENDPOINT_COMMAND',
        targetId: commandId,
        outcome: status === CommandStatus.COMPLETED
          ? SecurityAuditOutcome.SUCCESS
          : SecurityAuditOutcome.FAILURE,
        details: {
          command: command.command,
          status,
          exitCode: result.exitCode ?? null,
        },
      });

      const updatedCommand = await tx.endpointCommand.findUnique({
        where: { id: commandId },
      });

      if (!updatedCommand) {
        throw new NotFoundException('Command not found.');
      }

      return updatedCommand;
    });
  }

  // ------------------------------------------------
  // Single Command (Dashboard - Tenant Protected)
  // ------------------------------------------------

  async getCommand(
    commandId: string,
    organizationId: string,
  ) {
    const command = await this.prisma.endpointCommand.findFirst({
      where: {
        id: commandId,
        endpoint: { organizationId },
      },
      include: {
        endpoint: {
          select: ENDPOINT_PUBLIC_SELECT,
        },
      },
    });

    if (!command) {
      throw new NotFoundException('Command not found.');
    }

    return command;
  }

  // ------------------------------------------------
  // Command History (Dashboard - Tenant Protected)
  // ------------------------------------------------

  async getCommandHistory(
    endpointId: string,
    organizationId: string,
    page = 1,
    limit = 20,
  ) {
    const endpoint = await this.prisma.endpoint.findFirst({
      where: {
        id: endpointId,
        organizationId,
      },
      select: { id: true },
    });

    if (!endpoint) {
      throw new NotFoundException('Endpoint not found.');
    }

    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const skip = (safePage - 1) * safeLimit;
    const where = {
      endpointId,
      endpoint: { organizationId },
    };

    const [items, total] = await Promise.all([
      this.prisma.endpointCommand.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: safeLimit,
        select: {
          id: true,
          endpointId: true,
          command: true,
          payload: true,
          status: true,
          output: true,
          error: true,
          exitCode: true,
          createdBy: true,
          createdAt: true,
          executedAt: true,
        },
      }),
      this.prisma.endpointCommand.count({ where }),
    ]);

    return {
      items,
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  private validateResult(
    command: string,
    result: CommandResultDto,
  ): CommandStatus {
    const isAllowedCommand = isAllowedEndpointCommand(command);

    if (result.unsupported) {
      if (
        isAllowedCommand ||
        typeof result.error !== 'string' ||
        !result.error.startsWith('NOT_IMPLEMENTED:') ||
        result.exitCode !== undefined ||
        !hasUnsupportedStatusMarker(result.output)
      ) {
        throw new BadRequestException(
          'Unsupported results must identify an unimplemented command and include its unsupported marker.',
        );
      }

      return CommandStatus.UNSUPPORTED;
    }

    if (
      typeof result.error === 'string' &&
      result.error.startsWith('NOT_IMPLEMENTED:')
    ) {
      throw new BadRequestException(
        'Unimplemented commands must be reported as unsupported.',
      );
    }

    if (result.success) {
      if (
        result.exitCode !== 0 ||
        result.output === undefined ||
        result.output === null ||
        result.error !== undefined
      ) {
        throw new BadRequestException(
          'Successful results require output, exit code 0, and no error.',
        );
      }

      return CommandStatus.COMPLETED;
    }

    if (
      typeof result.error !== 'string' ||
      !result.error.trim() ||
      result.exitCode === 0
    ) {
      throw new BadRequestException(
        'Failed results require an error and cannot report exit code 0.',
      );
    }

    return CommandStatus.FAILED;
  }
}
