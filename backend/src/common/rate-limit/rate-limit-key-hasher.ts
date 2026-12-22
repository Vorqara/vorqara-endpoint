import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';

@Injectable()
export class RateLimitKeyHasher {
  private readonly processKey = randomBytes(32);

  hash(parts: readonly string[]): string {
    return createHmac('sha256', this.processKey)
      .update(parts.join('\u0000'), 'utf8')
      .digest('hex');
  }
}
