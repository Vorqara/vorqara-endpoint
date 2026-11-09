import { Test, TestingModule } from '@nestjs/testing';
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

  it('register should delegate to authService.register', async () => {
    const dto = {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@vorqara.com',
      password: 'Password123!',
    };
    authService.register.mockResolvedValue({ accessToken: 'jwt', user: {} });

    const result = await controller.register(dto);
    expect(authService.register).toHaveBeenCalledWith(dto);
    expect(result.accessToken).toBe('jwt');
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
