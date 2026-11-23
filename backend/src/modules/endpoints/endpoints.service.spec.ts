import { Test, TestingModule } from '@nestjs/testing';
import { EndpointStatus, OperatingSystem } from '@prisma/client';
import { EndpointsService } from './endpoints.service';
import { PrismaService } from '../../database/prisma.service';

describe('EndpointsService', () => {
  let service: EndpointsService;
  let prisma: {
    endpoint: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      count: jest.Mock;
    };
  };

  const sampleEndpoint = {
    id: 'ep-uuid-1',
    organizationId: '00000000-0000-0000-0000-000000000001',
    hostname: 'WIN-DESKTOP-1',
    operatingSystem: OperatingSystem.WINDOWS,
    status: EndpointStatus.ONLINE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    prisma = {
      endpoint: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EndpointsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<EndpointsService>(EndpointsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('register should persist endpoint', async () => {
    prisma.endpoint.create.mockResolvedValue(sampleEndpoint);

    const result = await service.register({
      hostname: 'WIN-DESKTOP-1',
      operatingSystem: OperatingSystem.WINDOWS,
    });

    expect(result.id).toBe('ep-uuid-1');
    expect(prisma.endpoint.create).toHaveBeenCalled();
  });

  it('heartbeat should update status and lastSeenAt', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(sampleEndpoint);
    prisma.endpoint.findUnique.mockResolvedValue(sampleEndpoint);
    prisma.endpoint.update.mockResolvedValue({
      ...sampleEndpoint,
      status: EndpointStatus.ONLINE,
    });

    const result = await service.heartbeat('ep-uuid-1', {
      ipAddress: '192.168.1.50',
    });

    expect(result.status).toBe(EndpointStatus.ONLINE);
    expect(prisma.endpoint.update).toHaveBeenCalled();
  });

  it('isolate should set status to ISOLATED', async () => {
    prisma.endpoint.findFirst.mockResolvedValue(sampleEndpoint);
    prisma.endpoint.findUnique.mockResolvedValue(sampleEndpoint);
    prisma.endpoint.update.mockResolvedValue({
      ...sampleEndpoint,
      status: EndpointStatus.ISOLATED,
    });

    const result = await service.isolate('ep-uuid-1');
    expect(result.status).toBe(EndpointStatus.ISOLATED);
    expect(prisma.endpoint.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ep-uuid-1' },
        data: { status: EndpointStatus.ISOLATED },
      }),
    );
  });
});
