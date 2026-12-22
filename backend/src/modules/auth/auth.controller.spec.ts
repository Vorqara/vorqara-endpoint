import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    register: jest.Mock;
    login: jest.Mock;
    getProfile: jest.Mock;
  };

  beforeEach(async () => {
    authService = {
      register: jest.fn(),
      login: jest.fn(),
      getProfile: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: authService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('rejects public registration requests', async () => {
    authService.register.mockRejectedValue(
      new ForbiddenException('Public registration is disabled.'),
    );

    await expect(
      controller.register(),
    ).rejects.toThrow(ForbiddenException);
    expect(authService.register).toHaveBeenCalledWith();
  });

  it('login should delegate to authService.login', async () => {
    const dto = {
      email: 'john@vorqara.com',
      password: 'Password123!',
    };
    authService.login.mockResolvedValue({ accessToken: 'jwt', user: {} });

    const result = await controller.login(dto);
    expect(authService.login).toHaveBeenCalledWith(dto);
    expect(result.accessToken).toBe('jwt');
  });
});
