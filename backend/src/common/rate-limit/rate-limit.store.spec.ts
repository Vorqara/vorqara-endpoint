import {
  InMemoryRateLimitStore,
  RATE_LIMIT_CLEANUP_BATCH_SIZE,
  RATE_LIMIT_MAX_BUCKETS,
} from './rate-limit.store';

describe('InMemoryRateLimitStore', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('allows requests within the limit and returns a retry interval after exhaustion', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    const store = new InMemoryRateLimitStore();

    await expect(store.consume('opaque-key', 2, 60_000)).resolves.toMatchObject(
      {
        allowed: true,
      },
    );
    await expect(store.consume('opaque-key', 2, 60_000)).resolves.toMatchObject(
      {
        allowed: true,
      },
    );
    await expect(store.consume('opaque-key', 2, 60_000)).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 60,
    });

    jest.advanceTimersByTime(60_000);
    await expect(store.consume('opaque-key', 2, 60_000)).resolves.toMatchObject(
      {
        allowed: true,
      },
    );
  });

  it('keeps endpoint buckets independent', async () => {
    const store = new InMemoryRateLimitStore();

    expect(await store.consume('auth-login-ip', 1, 60_000)).toMatchObject({
      allowed: true,
    });
    expect(await store.consume('auth-login-ip', 1, 60_000)).toMatchObject({
      allowed: false,
    });
    expect(await store.consume('agent-login-ip', 1, 60_000)).toMatchObject({
      allowed: true,
    });
  });

  it('cleans expired buckets in bounded batches', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    const store = new InMemoryRateLimitStore();
    const buckets = store['buckets'];

    for (let index = 0; index < 600; index += 1) {
      buckets.set(`expired-${index}`, {
        count: 1,
        resetAt: Date.now() - 1,
      });
    }

    for (let index = 0; index < RATE_LIMIT_CLEANUP_BATCH_SIZE; index += 1) {
      await store.consume(`fresh-${index}`, 1, 60_000);
    }

    expect(buckets.size).toBe(600);
  });

  it('caps unique-key storage at its configured maximum', async () => {
    const store = new InMemoryRateLimitStore();
    const batchSize = 1_000;

    for (let offset = 0; offset < RATE_LIMIT_MAX_BUCKETS; offset += batchSize) {
      const batch = Array.from({ length: batchSize }, (_, index) =>
        store.consume(`unique-${offset + index}`, 1, 60_000),
      );
      const results = await Promise.all(batch);
      expect(results.every((result) => result.allowed)).toBe(true);
    }

    await expect(
      store.consume('one-more-unique-key', 1, 60_000),
    ).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 60,
    });
  });
});
