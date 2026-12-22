import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';

import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AuthService } from './auth.service';

import { LoginDto } from './dto/login.dto';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @RateLimit({
    name: 'auth-register',
    ipLimit: 20,
    windowMs: 60 * 60 * 1000,
  })
  @ApiOperation({
    summary: 'Public registration is disabled',
  })
  register() {
    return this.authService.register();
  }

  @Post('login')
  @RateLimit({
    name: 'auth-login',
    ipLimit: 60,
    windowMs: 15 * 60 * 1000,
    identifier: {
      field: 'email',
      normalization: 'email',
      limit: 12,
      windowMs: 15 * 60 * 1000,
    },
  })
  @ApiOperation({
    summary: 'Login user',
  })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get current authenticated user',
  })
  getProfile(@CurrentUser() user: any) {
    return this.authService.getProfile(user.id);
  }
}
