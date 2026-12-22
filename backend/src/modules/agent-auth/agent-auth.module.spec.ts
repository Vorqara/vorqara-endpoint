import { ConfigService } from '@nestjs/config';

import { createAgentAuthJwtOptions } from './agent-auth.module';

describe('agent auth startup configuration', () => {
  const validKey = Buffer.alloc(32, 0x42).toString('base64');

  it('accepts a valid recovery key and preserves the agent JWT lifetime', () => {
    const options = createAgentAuthJwtOptions(
      new ConfigService({
        JWT_SECRET: 'test-jwt-secret-for-agent-module-spec',
        AGENT_RECOVERY_ENCRYPTION_KEY: validKey,
      }),
    );

    expect(options.signOptions?.expiresIn).toBe('30d');
  });

  it.each([undefined, '', 'not-base64', Buffer.alloc(31).toString('base64')])(
    'rejects invalid recovery key configuration at startup: %s',
    (key) => {
      const configService = new ConfigService({
        JWT_SECRET: 'test-jwt-secret-for-agent-module-spec',
        AGENT_RECOVERY_ENCRYPTION_KEY: key,
      });

      expect(() => createAgentAuthJwtOptions(configService)).toThrow(
        'AGENT_RECOVERY_ENCRYPTION_KEY',
      );
    },
  );
});
