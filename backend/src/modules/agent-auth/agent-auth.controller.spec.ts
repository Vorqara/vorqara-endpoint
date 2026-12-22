import { Test, TestingModule } from '@nestjs/testing';
import { AgentAuthController } from './agent-auth.controller';
import { AgentAuthService } from './agent-auth.service';

describe('AgentAuthController', () => {
  let controller: AgentAuthController;
  let service: {
    login: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      login: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AgentAuthController],
      providers: [
        {
          provide: AgentAuthService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<AgentAuthController>(AgentAuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('login should delegate to service.login', async () => {
    const dto = {
      endpointId: 'ep-123',
      deviceSecret: 'vorq_devsec_test123',
      agentVersion: '0.1.0',
    };
    service.login.mockResolvedValue({
      accessToken: 'agent-jwt',
      tokenType: 'Bearer',
      expiresIn: '30d',
    });

    const result = await controller.login(dto);
    expect(service.login).toHaveBeenCalledWith(dto);
    expect(result.accessToken).toBe('agent-jwt');
  });
});
