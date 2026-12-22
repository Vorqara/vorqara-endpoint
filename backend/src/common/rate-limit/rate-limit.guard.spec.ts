import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { RateLimitPolicy, RateLimitResult } from './rate-limit.constants';
import {
  extractClientIp,
  HttpRateLimitRequest,
  normalizeRateLimitIdentifier,
  RateLimitGuard,
} from './rate-limit.guard';
import { RateLimitKeyHasher } from './rate-limit-key-hasher';

describe('RateLimitGuard', () => {
  const policy: RateLimitPolicy = {
    name: 'auth-login',
    ipLimit: 60,
    windowMs: 900_000,
    identifier: {
      field: 'email',
      normalization: 'email',
      limit: 12,
      windowMs: 900_000,
    },
  };

  let guard: RateLimitGuard;
  let store: { consume: jest.Mock<Promise<RateLimitResult>, unknown[]> };
  let hasher: RateLimitKeyHasher;
  let response: { setHeader: jest.Mock };

  const run = (request: HttpRateLimitRequest) => {
    const reflector = {
      get: jest.fn().mockReturnValue(policy),
    };
    const context = {
      getHandler: () => jest.fn(),
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    guard = new RateLimitGuard(
      reflector as unknown as Reflector,
      store,
      hasher,
    );
    return guard.canActivate(context);
  };

  beforeEach(() => {
    store = {
      consume: jest.fn().mockResolvedValue({
        allowed: true,
        retryAfterSeconds: 30,
      }),
    };
    hasher = new RateLimitKeyHasher();
    response = { setHeader: jest.fn() };
  });

  it('uses the direct socket peer and ignores forwarded headers', () => {
    expect(
      extractClientIp({
        socket: { remoteAddress: '192.0.2.10' },
        headers: { 'x-forwarded-for': '198.51.100.200' },
      }),
    ).toBe('192.0.2.10');
    expect(
      extractClientIp({
        socket: { remoteAddress: '::ffff:192.0.2.10' },
        headers: { 'x-real-ip': '198.51.100.200' },
      }),
    ).toBe('192.0.2.10');
  });

  it('normalizes email casing, whitespace, and Unicode compatibility forms', () => {
    expect(normalizeRateLimitIdentifier('  USER@Example.TEST  ', 'email')).toBe(
      'user@example.test',
    );
    expect(normalizeRateLimitIdentifier('ＵSER@Example.TEST', 'email')).toBe(
      'user@example.test',
    );
  });

  it('counts IP and normalized identifier dimensions with opaque keys', async () => {
    await run({
      socket: { remoteAddress: '192.0.2.10' },
      body: { email: 'User@Example.test' },
    });
    await run({
      socket: { remoteAddress: '192.0.2.10' },
      body: { email: ' user@example.TEST ' },
    });

    expect(store.consume).toHaveBeenCalledTimes(4);
    const calls = store.consume.mock.calls;
    expect(calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
    expect(calls[1][0]).toBe(calls[3][0]);
    expect(calls[1][0]).not.toContain('user@example.test');
  });

  it('returns HTTP 429 with Retry-After and a non-sensitive message when limited', async () => {
    store.consume
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 40 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 17 });

    let thrown: unknown;
    try {
      await run({
        socket: { remoteAddress: '192.0.2.10' },
        body: { email: 'private@example.test' },
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getStatus()).toBe(429);
    expect((thrown as HttpException).getResponse()).toBe(
      'Too many requests. Please retry later.',
    );
    expect(
      JSON.stringify((thrown as HttpException).getResponse()),
    ).not.toContain('private@example.test');
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '17');
  });

  it('does not expose identifiers or log request values on IP limits', async () => {
    store.consume.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 5,
    });
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    await expect(
      run({
        socket: { remoteAddress: '192.0.2.10' },
        headers: { 'x-forwarded-for': 'token-secret' },
        body: { email: 'private@example.test', password: 'password-secret' },
      }),
    ).rejects.toMatchObject({ status: 429 });

    expect(store.consume).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
  });
});
