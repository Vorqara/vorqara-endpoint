import { SecurityEvidenceDto } from './dto/recommendations.dto';

export interface SecurityRecommendationResult {
  provider: 'disabled' | 'configured';
  recommendations: string[];
  groundedInEvidence: boolean;
  warning?: string;
}

export interface SecurityRecommendationProvider {
  recommend(evidence: SecurityEvidenceDto): Promise<SecurityRecommendationResult>;
}

export class DisabledSecurityRecommendationProvider
  implements SecurityRecommendationProvider
{
  async recommend(): Promise<SecurityRecommendationResult> {
    return {
      provider: 'disabled',
      recommendations: [],
      groundedInEvidence: true,
      warning:
        'AI provider is not configured. No recommendations were generated.',
    };
  }
}

export class HttpSecurityRecommendationProvider
  implements SecurityRecommendationProvider
{
  constructor(
    private readonly endpointUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async recommend(
    evidence: SecurityEvidenceDto,
  ): Promise<SecurityRecommendationResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(this.endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: 'system',
              content:
                'You are a defensive endpoint security assistant. Use only the supplied evidence. Do not claim scans or remediation occurred. Return JSON with a recommendations array of short actionable strings.',
            },
            { role: 'user', content: JSON.stringify(evidence) },
          ],
          response_format: { type: 'json_object' },
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`AI provider returned HTTP ${response.status}.`);
      }
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (!content) throw new Error('AI provider returned no structured content.');
      const parsed = JSON.parse(content) as { recommendations?: unknown };
      if (
        !Array.isArray(parsed.recommendations) ||
        parsed.recommendations.length > 20 ||
        parsed.recommendations.some(
          (item) => typeof item !== 'string' || item.trim().length === 0,
        )
      ) {
        throw new Error('AI provider returned invalid recommendations.');
      }
      return {
        provider: 'configured',
        recommendations: parsed.recommendations as string[],
        groundedInEvidence: true,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
