import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CommandStatus, EndpointStatus } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { EndpointCommandsService } from './endpoint-commands.service';

describe('EndpointCommandsService', () => {
  let service: EndpointCommandsService;
  let prisma: {
    $transaction: jest.Mock;
    endpoint: {
      findFirst: jest.Mock;
    };
    endpointCommand: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      count: jest.Mock;
    };
    securityAuditEvent: {
      create: jest.Mock;
    };
  };

  const activeEndpoint = {
    organizationId: 'org-1',
    status: EndpointStatus.ONLINE,
    credentialRevokedAt: null,
  };

  const runningCommand = {
    id: 'command-1',
    endpointId: 'endpoint-1',
    command: 'GET_SYSTEM_INFO',
    status: CommandStatus.RUNNING,
    endpoint: activeEndpoint,
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      endpoint: { findFirst: jest.fn() },
      endpointCommand: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn(),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit' }),
      },
    };
    prisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) => callback(prisma),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EndpointCommandsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<EndpointCommandsService>(EndpointCommandsService);
  });

  it('refuses remediation commands at the service boundary', async () => {
    await expect(
      service.queueCommand(
        'endpoint-1',
        'endpoint:isolate',
        'org-1',
        undefined,
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('validates process termination payloads', async () => {
    await expect(
      service.queueCommand(
        'endpoint-1',
        'process.terminate',
        'org-1',
        { pid: 0 },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('only accepts allowlisted PowerShell operations', async () => {
    await expect(
      service.queueCommand(
        'endpoint-1',
        'powershell.run',
        'org-1',
        { operation: 'REMOVE_FILE', script: 'Remove-Item C:\\temp\\data' },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not queue commands for retired or revoked endpoints', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(null);

    await expect(
      service.queueCommand(
        'endpoint-1',
        'GET_SYSTEM_INFO',
        'org-1',
        undefined,
        'user-1',
      ),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.endpoint.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          credentialRevokedAt: null,
          status: { not: EndpointStatus.RETIRED },
        }),
      }),
    );
    expect(prisma.endpointCommand.create).not.toHaveBeenCalled();
  });

  it('transitions only a pending command to running and audits the transition', async () => {
    prisma.endpointCommand.findUnique
      .mockResolvedValueOnce({
        ...runningCommand,
        status: CommandStatus.PENDING,
      })
      .mockResolvedValueOnce({
        ...runningCommand,
        status: CommandStatus.RUNNING,
      });
    prisma.endpointCommand.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.markRunning('command-1', 'endpoint-1'),
    ).resolves.toMatchObject({ status: CommandStatus.RUNNING });
    expect(prisma.endpointCommand.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'command-1',
        endpointId: 'endpoint-1',
        status: CommandStatus.PENDING,
      },
      data: { status: CommandStatus.RUNNING },
    });
    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'ENDPOINT_COMMAND_STARTED',
        outcome: 'SUCCESS',
      }),
    });
  });

  it('rejects duplicate or invalid transitions to running', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue(runningCommand);

    await expect(
      service.markRunning('command-1', 'endpoint-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
    expect(prisma.securityAuditEvent.create).not.toHaveBeenCalled();
  });

  it('rejects a running claim when its compare-and-set loses a race', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue({
      ...runningCommand,
      status: CommandStatus.PENDING,
    });
    prisma.endpointCommand.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.markRunning('command-1', 'endpoint-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.securityAuditEvent.create).not.toHaveBeenCalled();
  });

  it('rejects a running transition for another endpoint', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue(runningCommand);

    await expect(
      service.markRunning('command-1', 'other-endpoint'),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
  });

  it('persists unsupported legacy execution as UNSUPPORTED, never COMPLETED', async () => {
    const legacyCommand = {
      ...runningCommand,
      command: 'endpoint:isolate',
    };
    prisma.endpointCommand.findUnique
      .mockResolvedValueOnce(legacyCommand)
      .mockResolvedValueOnce({
        ...legacyCommand,
        status: CommandStatus.UNSUPPORTED,
      });
    prisma.endpointCommand.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: false,
          unsupported: true,
          output: { status: 'UNSUPPORTED' },
          error: 'NOT_IMPLEMENTED: unsupported',
        },
        'endpoint-1',
      ),
    ).resolves.toMatchObject({ status: CommandStatus.UNSUPPORTED });
    expect(prisma.endpointCommand.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: CommandStatus.RUNNING,
        }),
        data: expect.objectContaining({
          status: CommandStatus.UNSUPPORTED,
        }),
      }),
    );
    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'ENDPOINT_COMMAND_RESULT_REPORTED',
        outcome: 'FAILURE',
        details: expect.objectContaining({
          status: CommandStatus.UNSUPPORTED,
        }),
      }),
    });
  });

  it('accepts a failed command result and preserves its failure state', async () => {
    prisma.endpointCommand.findUnique
      .mockResolvedValueOnce(runningCommand)
      .mockResolvedValueOnce({
        ...runningCommand,
        status: CommandStatus.FAILED,
      });
    prisma.endpointCommand.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: false,
          error: 'Agent diagnostic failed.',
          exitCode: 1,
        },
        'endpoint-1',
      ),
    ).resolves.toMatchObject({ status: CommandStatus.FAILED });
    expect(prisma.securityAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        outcome: 'FAILURE',
        details: expect.objectContaining({ status: CommandStatus.FAILED }),
      }),
    });
  });

  it('rejects results unless the command is RUNNING', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue({
      ...runningCommand,
      status: CommandStatus.PENDING,
    });

    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: true,
          output: { hostname: 'WIN-01' },
          exitCode: 0,
        },
        'endpoint-1',
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a duplicate or replayed result after a terminal transition', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue({
      ...runningCommand,
      status: CommandStatus.COMPLETED,
    });

    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: false,
          error: 'replayed failure',
          exitCode: 1,
        },
        'endpoint-1',
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a result when its compare-and-set loses a race', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue(runningCommand);
    prisma.endpointCommand.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: false,
          error: 'Agent diagnostic failed.',
          exitCode: 1,
        },
        'endpoint-1',
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.securityAuditEvent.create).not.toHaveBeenCalled();
  });

  it('rejects unsupported results for currently supported commands', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue(runningCommand);

    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: false,
          unsupported: true,
          output: { status: 'UNSUPPORTED' },
          error: 'NOT_IMPLEMENTED: unsupported',
        },
        'endpoint-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
  });

  it('rejects successful outcomes without exit code zero and output', async () => {
    prisma.endpointCommand.findUnique.mockResolvedValue(runningCommand);

    await expect(
      service.saveCommandResult(
        'command-1',
        { success: true, output: { hostname: 'WIN-01' } },
        'endpoint-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
  });

  it('blocks command execution and results after retirement', async () => {
    const retiredCommand = {
      ...runningCommand,
      endpoint: {
        ...activeEndpoint,
        status: EndpointStatus.RETIRED,
        credentialRevokedAt: new Date(),
      },
    };
    prisma.endpointCommand.findUnique.mockResolvedValue(retiredCommand);

    await expect(
      service.markRunning('command-1', 'endpoint-1'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.saveCommandResult(
        'command-1',
        {
          success: true,
          output: { hostname: 'WIN-01' },
          exitCode: 0,
        },
        'endpoint-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.endpointCommand.updateMany).not.toHaveBeenCalled();
  });

  it('lists paginated tenant-scoped command history for an endpoint', async () => {
    prisma.endpoint.findFirst.mockResolvedValue({ id: 'endpoint-1' });
    prisma.endpointCommand.findMany.mockResolvedValue([
      {
        id: 'cmd-2',
        endpointId: 'endpoint-1',
        command: 'GET_SYSTEM_INFO',
        status: CommandStatus.COMPLETED,
      },
    ]);
    prisma.endpointCommand.count.mockResolvedValue(1);

    const history = await service.getCommandHistory('endpoint-1', 'org-1', 2, 10);

    expect(history).toEqual({
      items: [
        expect.objectContaining({
          id: 'cmd-2',
          status: CommandStatus.COMPLETED,
        }),
      ],
      total: 1,
      page: 2,
      limit: 10,
    });
    expect(prisma.endpoint.findFirst).toHaveBeenCalledWith({
      where: { id: 'endpoint-1', organizationId: 'org-1' },
      select: { id: true },
    });
    expect(prisma.endpointCommand.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { endpointId: 'endpoint-1', endpoint: { organizationId: 'org-1' } },
        orderBy: { createdAt: 'desc' },
        skip: 10,
        take: 10,
      }),
    );
  });

  it('throws NotFoundException when listing command history for an endpoint outside the tenant', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(null);

    await expect(
      service.getCommandHistory('endpoint-1', 'other-org', 1, 20),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.endpointCommand.findMany).not.toHaveBeenCalled();
  });
});
