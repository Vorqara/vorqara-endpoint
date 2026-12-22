import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isIP } from 'node:net';

import { RATE_LIMIT_POLICY, RATE_LIMIT_STORE } from './rate-limit.constants';
import type { RateLimitPolicy, RateLimitStore } from './rate-limit.constants';
import { RateLimitKeyHasher } from './rate-limit-key-hasher';

export interface HttpRateLimitRequest {
  body?: Record<string, unknown>;
  socket?: {
    remoteAddress?: string;
  };
  headers?: Record<string, string | string[] | undefined>;
}

export function extractClientIp(request: HttpRateLimitRequest): string {
  const remoteAddress = request.socket?.remoteAddress;
  if (!remoteAddress) {
    return 'unknown';
  }

  const normalized = remoteAddress.toLowerCase().startsWith('::ffff:')
    ? remoteAddress.slice(7)
    : remoteAddress;

  return isIP(normalized) ? normalized.toLowerCase() : 'unknown';
}

export function normalizeRateLimitIdentifier(
  value: string,
  normalization: 'email' | 'opaque',
) {
  const normalized = value.normalize('NFKC').trim();
  return normalization === 'email'
    ? normalized.toLowerCase()
    : normalized.replace(/\s+/g, '').toLowerCase();
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(RATE_LIMIT_STORE)
    private readonly store: RateLimitStore,
    private readonly keyHasher: RateLimitKeyHasher,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.get<RateLimitPolicy>(
      RATE_LIMIT_POLICY,
      context.getHandler(),
    );
    if (!policy) {
      return true;
    }

    const request = context.switchToHttp().getRequest<HttpRateLimitRequest>();
    const response = context.switchToHttp().getResponse();
    const clientIp = extractClientIp(request);
    const ipResult = await this.store.consume(
      this.keyHasher.hash([policy.name, 'ip', clientIp]),
      policy.ipLimit,
      policy.windowMs,
    );

    if (!ipResult.allowed) {
      this.reject(response, ipResult.retryAfterSeconds);
    }

    if (policy.identifier) {
      const rawIdentifier = request.body?.[policy.identifier.field];
      if (
        typeof rawIdentifier === 'string' &&
        rawIdentifier.trim().length > 0
      ) {
        const identifier = normalizeRateLimitIdentifier(
          rawIdentifier,
          policy.identifier.normalization,
        );
        const identifierResult = await this.store.consume(
          this.keyHasher.hash([
            policy.name,
            'identifier',
            clientIp,
            identifier,
          ]),
          policy.identifier.limit,
          policy.identifier.windowMs,
        );

        if (!identifierResult.allowed) {
          this.reject(response, identifierResult.retryAfterSeconds);
        }
      }
    }

    return true;
  }

  private reject(
    response: { setHeader: (name: string, value: string) => void },
    retryAfterSeconds: number,
  ): never {
    response.setHeader('Retry-After', String(retryAfterSeconds));
    throw new HttpException(
      'Too many requests. Please retry later.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
