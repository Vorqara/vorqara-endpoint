import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecurityEvidenceDto } from './dto/recommendations.dto';
import {
  DisabledSecurityRecommendationProvider,
  HttpSecurityRecommendationProvider,
  SecurityRecommendationProvider,
  SecurityRecommendationResult,
} from './security-recommendation.provider';

@Injectable()
export class SecurityIntelligenceService {
  private readonly logger = new Logger(SecurityIntelligenceService.name);
  private readonly provider: SecurityRecommendationProvider;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('AI_PROVIDER_API_KEY')?.trim();
    const endpointUrl = config.get<string>('AI_PROVIDER_URL')?.trim();
    const model =
      config.get<string>('AI_PROVIDER_MODEL')?.trim() || 'openai-compatible';
    this.provider =
      apiKey && endpointUrl
        ? new HttpSecurityRecommendationProvider(endpointUrl, apiKey, model)
        : new DisabledSecurityRecommendationProvider();
  }

  setProviderForTests(provider: SecurityRecommendationProvider): void {
    (this as unknown as { provider: SecurityRecommendationProvider }).provider =
      provider;
  }

  async recommend(
    evidence: SecurityEvidenceDto,
  ): Promise<SecurityRecommendationResult> {
    try {
      return await this.provider.recommend(evidence);
    } catch (error) {
      this.logger.warn('AI recommendation provider failed.');
      return {
        provider: 'disabled',
        recommendations: [],
        groundedInEvidence: true,
        warning: 'AI recommendations are temporarily unavailable.',
      };
    }
  }
}
