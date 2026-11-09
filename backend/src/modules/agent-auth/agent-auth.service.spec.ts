import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { AgentAuthService } from './agent-auth.service';

describe('AgentAuthService', () => {
  let service: AgentAuthService;
  let jwtService: {
    signAsync: jest.Mock;
  };

  beforeEach(async () => {
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('mock-agent-jwt'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentAuthService,
        {
          provide: JwtService,
          useValue: jwtService,
        },
      ],
    }).compile();

    service = module.get<AgentAuthService>(AgentAuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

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
