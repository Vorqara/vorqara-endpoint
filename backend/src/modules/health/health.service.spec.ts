import { PrismaService } from '../../database/prisma.service';
import { HEALTH_CHECK_TIMEOUT_MS, HealthService } from './health.service';

describe('HealthService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('reports database readiness after a successful read-only query', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ result: 1 }]),
    } as unknown as PrismaService;
    const service = new HealthService(prisma);

    await expect(service.isDatabaseReady()).resolves.toBe(true);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('reports database errors as unavailable without exposing their details', async () => {
    const prisma = {
      $queryRaw: jest
        .fn()
        .mockRejectedValue(new Error('private database connection detail')),
    } as unknown as PrismaService;
    const service = new HealthService(prisma);

    await expect(service.isDatabaseReady()).resolves.toBe(false);
  });

  it('bounds a stalled readiness query by the configured timeout', async () => {
    jest.useFakeTimers();
    const prisma = {
      $queryRaw: jest.fn(() => new Promise<never>(() => undefined)),
    } as unknown as PrismaService;
    const service = new HealthService(prisma);
    const readiness = service.isDatabaseReady();

    await jest.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS);

    await expect(readiness).resolves.toBe(false);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
