import { SetMetadata } from '@nestjs/common';

import { RATE_LIMIT_POLICY, RateLimitPolicy } from './rate-limit.constants';

export const RateLimit = (policy: RateLimitPolicy) =>
  SetMetadata(RATE_LIMIT_POLICY, policy);
