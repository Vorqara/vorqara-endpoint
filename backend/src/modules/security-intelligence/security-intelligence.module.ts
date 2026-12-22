import { Module } from '@nestjs/common';
import { SecurityIntelligenceController } from './security-intelligence.controller';
import { SecurityIntelligenceService } from './security-intelligence.service';

@Module({
  controllers: [SecurityIntelligenceController],
  providers: [SecurityIntelligenceService],
  exports: [SecurityIntelligenceService],
})
export class SecurityIntelligenceModule {}
