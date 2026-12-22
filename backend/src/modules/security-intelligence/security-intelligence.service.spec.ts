import { ConfigService } from '@nestjs/config';
import { SecurityIntelligenceService } from './security-intelligence.service';
import { SecurityRecommendationProvider } from './security-recommendation.provider';
import { SecurityEvidenceDto } from './dto/recommendations.dto';

describe('SecurityIntelligenceService', () => {
  const evidence: SecurityEvidenceDto = {
    cpuUsage: 20,
    memoryUsage: 30,
    diskUsage: 40,
    uptimeSeconds: 100,
    defenderEnabled: true,
    firewallEnabled: true,
    bitlockerEnabled: true,
    secureBootEnabled: true,
    tpmEnabled: true,
    agentRunning: true,
    networkConnected: true,
    pendingRestart: false,
    findings: ['Defender real-time protection is enabled.'],
  };

  it('defaults to a disabled provider and never fabricates recommendations', async () => {
    const service = new SecurityIntelligenceService(
      new ConfigService({}),
    );
    await expect(service.recommend(evidence)).resolves.toEqual(
      expect.objectContaining({
        provider: 'disabled',
        recommendations: [],
        groundedInEvidence: true,
      }),
    );
  });

  it('returns controlled provider test-double output without treating it as a live scan', async () => {
    const provider: SecurityRecommendationProvider = {
      recommend: jest.fn().mockResolvedValue({
        provider: 'configured',
        recommendations: ['Review the existing Defender evidence.'],
        groundedInEvidence: true,
      }),
    };
    const service = new SecurityIntelligenceService(new ConfigService({}));
    service.setProviderForTests(provider);

    await expect(service.recommend(evidence)).resolves.toEqual({
      provider: 'configured',
      recommendations: ['Review the existing Defender evidence.'],
      groundedInEvidence: true,
    });
  });

  it('fails closed when a provider throws', async () => {
    const provider: SecurityRecommendationProvider = {
      recommend: jest.fn().mockRejectedValue(new Error('provider unavailable')),
    };
    const service = new SecurityIntelligenceService(new ConfigService({}));
    service.setProviderForTests(provider);

    await expect(service.recommend(evidence)).resolves.toEqual(
      expect.objectContaining({
        provider: 'disabled',
        recommendations: [],
        warning: 'AI recommendations are temporarily unavailable.',
      }),
    );
  });
});
