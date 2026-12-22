import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import type { JwtModuleOptions } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { AgentAuthController } from './agent-auth.controller';
import { AgentAuthService } from './agent-auth.service';
import { AgentJwtStrategy } from './strategies/agent-jwt.strategy';
import { validateRecoveryEncryptionKey } from './credential-recovery.crypto';

export function createAgentAuthJwtOptions(
  configService: ConfigService,
): JwtModuleOptions {
  validateRecoveryEncryptionKey(
    configService.get<string>('AGENT_RECOVERY_ENCRYPTION_KEY'),
  );

  return {
    secret: configService.getOrThrow<string>('JWT_SECRET'),
    signOptions: {
      expiresIn: '30d',
    },
  };
}

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: createAgentAuthJwtOptions,
    }),
  ],

  controllers: [AgentAuthController],

  providers: [AgentAuthService, AgentJwtStrategy],

  exports: [AgentAuthService],
})
export class AgentAuthModule {}
