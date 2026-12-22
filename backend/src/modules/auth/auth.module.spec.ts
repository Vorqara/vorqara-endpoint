import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { createUserJwtOptions, parseUserJwtExpiration } from './auth.module';

describe('user JWT configuration', () => {
  it.each([
    ['15m', 900],
    ['1.5 hours', 5400],
    ['3600000', 3600],
  ])(
    'parses the configured lifetime %s without extending it',
    (value, expected) => {
      expect(parseUserJwtExpiration(value)).toBe(expected);
    },
  );

  it.each([
    undefined,
    '',
    '   ',
    'invalid',
    'NaN',
    'Infinity',
    '-1h',
    '0',
    '0s',
    '500ms',
    '1e1000',
  ])('rejects invalid lifetime configuration %s', (value) => {
    expect(() => parseUserJwtExpiration(value)).toThrow(
      'JWT_EXPIRES_IN must be explicitly configured',
    );
  });

  it('rejects invalid lifetime configuration in the startup options factory', () => {
    const configService = new ConfigService({
      JWT_SECRET: 'test-jwt-secret-for-auth-module-spec',
    });

    expect(() => createUserJwtOptions(configService)).toThrow(
      'JWT_EXPIRES_IN must be explicitly configured',
    );
  });

  it('issues user JWTs with an expiration claim using configured options', async () => {
    const configService = new ConfigService({
      JWT_SECRET: 'test-jwt-secret-for-auth-module-spec',
      JWT_EXPIRES_IN: '15m',
    });
    const jwtService = new JwtService(createUserJwtOptions(configService));

    const token = await jwtService.signAsync({ sub: 'user-1' });

    expect(jwtService.decode(token)).toEqual(
      expect.objectContaining({ exp: expect.any(Number) }),
    );
  });
});
