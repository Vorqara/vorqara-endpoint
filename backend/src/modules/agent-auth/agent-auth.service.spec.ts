import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { EndpointStatus } from '@prisma/client';

import { AgentAuthService } from './agent-auth.service';
import { PrismaService } from '../../database/prisma.service';

describe('AgentAuthService', () => {
  let service: AgentAuthService;
  let jwtService: {
    signAsync: jest.Mock;
  };
  let prisma: {
    endpoint: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
  };

  beforeEach(async () => {
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('mock-agent-jwt'),
    };
    prisma = {
      endpoint: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentAuthService,
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<AgentAuthService>(AgentAuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Legacy Beta Authentication (registrationKey)', () => {
    it('should authenticate with valid registration key', async () => {
      const dto = {
        registrationKey: process.env.AGENT_REGISTRATION_KEY || 'vorqara-agent-dev',
        hostname: 'WIN-TEST',
        operatingSystem: 'WINDOWS',
        agentVersion: '0.1.0',
      };

      const result = await service.login(dto);
      expect(result.accessToken).toBe('mock-agent-jwt');
      expect(result.tokenType).toBe('Bearer');
    });

    it('should throw UnauthorizedException on invalid registration key', async () => {
      const dto = {
        registrationKey: 'invalid-key-xyz',
        hostname: 'WIN-TEST',
        operatingSystem: 'WINDOWS',
        agentVersion: '0.1.0',
      };

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('Per-Device Secret Authentication', () => {
    it('should authenticate with valid endpointId and deviceSecret', async () => {
      const rawSecret = 'vorq_devsec_test123456';
      const hash = await bcrypt.hash(rawSecret, 10);

      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-123',
        organizationId: 'org-1',
        hostname: 'WIN-TEST',
        operatingSystem: 'WINDOWS',
        agentVersion: '0.4.0',
        status: EndpointStatus.ONLINE,
        deviceSecretHash: hash,
        credentialRevokedAt: null,
      });
      prisma.endpoint.update.mockResolvedValue({});

      const result = await service.login({
        endpointId: 'ep-123',
        deviceSecret: rawSecret,
      });

      expect(result.accessToken).toBe('mock-agent-jwt');
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: 'ep-123',
          organizationId: 'org-1',
          type: 'agent',
        }),
      );
    });

    it('should reject invalid deviceSecret', async () => {
      const hash = await bcrypt.hash('correct-secret', 10);

      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-123',
        organizationId: 'org-1',
        status: EndpointStatus.ONLINE,
        deviceSecretHash: hash,
        credentialRevokedAt: null,
      });

      await expect(
        service.login({
          endpointId: 'ep-123',
          deviceSecret: 'wrong-secret',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should reject login for revoked endpoint', async () => {
      prisma.endpoint.findUnique.mockResolvedValue({
        id: 'ep-revoked',
        organizationId: 'org-1',
        status: EndpointStatus.RETIRED,
        credentialRevokedAt: new Date(),
        deviceSecretHash: 'hash',
      });

      await expect(
        service.login({
          endpointId: 'ep-revoked',
          deviceSecret: 'secret',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
