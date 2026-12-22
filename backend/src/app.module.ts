import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { PrismaModule } from './database/prisma.module';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { EndpointsModule } from './modules/endpoints/endpoints.module';
import { AgentAuthModule } from './modules/agent-auth/agent-auth.module';
import { EndpointCommandsModule } from './modules/endpoint-commands/endpoint-commands.module';
import { EndpointHealthModule } from './modules/endpoint-health/endpoint-health.module';
import { HealthIntelligenceModule } from './modules/health-intelligence/health-intelligence.module';
import { EnrollmentTokensModule } from './modules/enrollment-tokens/enrollment-tokens.module';
import { SecurityAuditModule } from './modules/security-audit/security-audit.module';
import { InvitationsModule } from './modules/invitations/invitations.module';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import { HealthModule } from './modules/health/health.module';
import { SecurityIntelligenceModule } from './modules/security-intelligence/security-intelligence.module';
import { validateStartupEnvironment } from './config/environment.validation';

Object.defineProperty(BigInt.prototype, 'toJSON', {
  configurable: true,
  writable: true,
  value: function (this: bigint) {
    return Number(this);
  },
});

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateStartupEnvironment,
    }),

    PrismaModule,

    AuthModule,

    UsersModule,

    OrganizationsModule,

    PermissionsModule,

    EndpointsModule,

    AgentAuthModule,

    EndpointCommandsModule,

    EndpointHealthModule,

    HealthIntelligenceModule,

    EnrollmentTokensModule,

    SecurityAuditModule,

    InvitationsModule,

    RateLimitModule,

    HealthModule,
    SecurityIntelligenceModule,
  ],

  controllers: [],

  providers: [],
})
export class AppModule {}
