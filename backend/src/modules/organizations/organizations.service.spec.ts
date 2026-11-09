import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { PrismaService } from '../../database/prisma.service';

describe('OrganizationsService', () => {
  let service: OrganizationsService;
  let prisma: {
    organization: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      organization: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<OrganizationsService>(OrganizationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('create should create organization when slug and email are unique', async () => {
    prisma.organization.findUnique.mockResolvedValue(null);
    prisma.organization.findFirst.mockResolvedValue(null);
    prisma.organization.create.mockResolvedValue({
      id: 'org-1',
      name: 'Acme Corp',
      slug: 'acme-corp',
      email: 'info@acme.com',
    });

    const result = await service.create({
      name: 'Acme Corp',
      slug: 'acme-corp',
      email: 'info@acme.com',
    });

    expect(result.id).toBe('org-1');
    expect(prisma.organization.create).toHaveBeenCalled();
  });

  it('create should throw ConflictException if slug already exists', async () => {
    prisma.organization.findUnique.mockResolvedValue({ id: 'existing-org' });

    await expect(
      service.create({
        name: 'Acme Corp',
        slug: 'acme-corp',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('findAll should return active organizations', async () => {
    prisma.organization.findMany.mockResolvedValue([
      { id: 'org-1', name: 'Acme Corp' },
    ]);

    const result = await service.findAll();
    expect(result).toHaveLength(1);
    expect(prisma.organization.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null },
      }),
    );
  });
});
