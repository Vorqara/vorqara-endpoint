import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { RATE_LIMIT_STORE } from './rate-limit.constants';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitKeyHasher } from './rate-limit-key-hasher';
import { InMemoryRateLimitStore } from './rate-limit.store';

@Global()
@Module({
  providers: [
    InMemoryRateLimitStore,
    RateLimitKeyHasher,
    {
      provide: RATE_LIMIT_STORE,
      useExisting: InMemoryRateLimitStore,
    },
    RateLimitGuard,
    {
      provide: APP_GUARD,
      useExisting: RateLimitGuard,
    },
  ],
  exports: [RATE_LIMIT_STORE],
})
export class RateLimitModule {}
