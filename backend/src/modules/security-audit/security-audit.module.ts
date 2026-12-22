import { Module } from '@nestjs/common';

import { PrismaModule } from '../../database/prisma.module';

import { SecurityAuditController } from './security-audit.controller';
import { SecurityAuditService } from './security-audit.service';

@Module({
  imports: [PrismaModule],
  controllers: [SecurityAuditController],
  providers: [SecurityAuditService],
})
export class SecurityAuditModule {}
