import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { OrganizationStatus, RoleType } from '@prisma/client';
import { OrganizationsService } from './organizations.service';
import { PrismaService } from '../../database/prisma.service';

describe('OrganizationsService', () => {
  let service: OrganizationsService;
  let prisma: {
    $transaction: jest.Mock;
    organization: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
    };
    role: {
      findFirst: jest.Mock;
    };
    organizationMember: {
      create: jest.Mock;
    };
    securityAuditEvent: {
      create: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      organization: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
      },
      role: {
        findFirst: jest.fn(),
      },
      organizationMember: {
        create: jest.fn(),
      },
      securityAuditEvent: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(prisma));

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
      country: 'Nigeria',
      timezone: 'Africa/Lagos',
    });

    expect(result.id).toBe('org-1');
    expect(prisma.organization.create).toHaveBeenCalled();
  });

  it('create with userId should automatically assign user as owner with ORG_ADMIN', async () => {
    prisma.organization.findUnique.mockResolvedValue(null);
    prisma.organization.findFirst.mockResolvedValue(null);
    prisma.organization.create.mockResolvedValue({
      id: 'org-1',
      name: 'Acme Corp',
      slug: 'acme-corp',
    });
    prisma.role.findFirst.mockResolvedValue({
      id: 'role-org-admin',
      name: 'ORG_ADMIN',
    });
    prisma.organizationMember.create.mockResolvedValue({
      id: 'mem-1',
      organizationId: 'org-1',
      userId: 'user-123',
      roleId: 'role-org-admin',
      isOwner: true,
    });

    const result = await service.create(
      {
        name: 'Acme Corp',
        slug: 'acme-corp',
        email: 'info@acme.com',
        country: 'Nigeria',
        timezone: 'Africa/Lagos',
      },
      'user-123',
    );

    expect(result.id).toBe('org-1');
    expect(prisma.organizationMember.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: 'org-1',
        userId: 'user-123',
        isOwner: true,
      }),
    });
    expect(prisma.role.findFirst).toHaveBeenCalledWith({
      where: { name: 'ORG_ADMIN', type: RoleType.SYSTEM },
    });
  });

  it('create should throw ConflictException if slug already exists', async () => {
    prisma.organization.findUnique.mockResolvedValue({ id: 'existing-org' });

    await expect(
      service.create({
        name: 'Acme Corp',
        slug: 'acme-corp',
        email: 'info@acme.com',
        country: 'Nigeria',
        timezone: 'Africa/Lagos',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('findAll should return active organizations scoped to user membership', async () => {
    prisma.organization.findMany.mockResolvedValue([
      { id: 'org-1', name: 'Acme Corp' },
    ]);

    const result = await service.findAll({ id: 'user-123', role: 'USER' });
    expect(result).toHaveLength(1);
    expect(prisma.organization.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deletedAt: null,
          members: {
            some: {
              userId: 'user-123',
              joinedAt: { not: null },
            },
          },
          status: {
            in: [OrganizationStatus.ACTIVE, OrganizationStatus.TRIAL],
          },
        }),
      }),
    );
  });
});
