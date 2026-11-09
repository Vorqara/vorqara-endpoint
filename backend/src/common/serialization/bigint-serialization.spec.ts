describe('BigInt Serialization & JSON Patch', () => {
  beforeAll(() => {
    // Apply the patch exactly as in main.ts
    (BigInt.prototype as any).toJSON = function () {
      return Number(this);
    };
  });

  it('should serialize BigInt fields without throwing TypeError: Do not know how to serialize a BigInt', () => {
    const healthPayload = {
      endpointId: 'ep-1234',
      uptimeSeconds: BigInt(864000),
      cpuUsage: 25.5,
    };

    expect(() => JSON.stringify(healthPayload)).not.toThrow();
    const serialized = JSON.stringify(healthPayload);
    const parsed = JSON.parse(serialized);

    expect(parsed.uptimeSeconds).toBe(864000);
    expect(typeof parsed.uptimeSeconds).toBe('number');
  });
});
