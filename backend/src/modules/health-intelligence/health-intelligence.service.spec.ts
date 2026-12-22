import { HealthIntelligenceService } from './health-intelligence.service';

describe('HealthIntelligenceService unknown telemetry handling', () => {
  const service = new HealthIntelligenceService();
  const baseInput = {
    cpuUsage: 10,
    memoryUsage: 20,
    diskUsage: 30,
    uptimeSeconds: 3600,
    agentRunning: true,
    networkConnected: null,
    pendingRestart: null,
  };

  it('does not treat unknown network or restart telemetry as healthy or unhealthy evidence', () => {
    const result = service.calculateHealth(baseInput);

    expect(result.healthScore).toBe(100);
    expect(result.findings).toEqual([]);
    expect(result.recommendations).toEqual([]);
  });

  it('creates findings only when the endpoint explicitly reports a disconnected network or pending restart', () => {
    const result = service.calculateHealth({
      ...baseInput,
      networkConnected: false,
      pendingRestart: true,
    });

    expect(result.healthScore).toBe(80);
    expect(result.findings.map((finding) => finding.title)).toEqual([
      'Network Disconnected',
      'Restart Required',
    ]);
  });
});
