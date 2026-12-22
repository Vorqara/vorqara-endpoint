export const RATE_LIMIT_POLICY = 'RATE_LIMIT_POLICY';
export const RATE_LIMIT_STORE = Symbol('RATE_LIMIT_STORE');

export interface RateLimitIdentifier {
  field: string;
  limit: number;
  windowMs: number;
  normalization: 'email' | 'opaque';
}

export interface RateLimitPolicy {
  name: string;
  ipLimit: number;
  windowMs: number;
  identifier?: RateLimitIdentifier;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  consume(
    opaqueKey: string,
    limit: number,
    windowMs: number,
  ): Promise<RateLimitResult>;
}
