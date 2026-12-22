import { validateStartupEnvironment } from './environment.validation';

const recoveryKey = Buffer.alloc(32, 0x37).toString('base64');

const validDevelopmentEnvironment = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://beta_user:beta_password@localhost:5432/vorqara',
  JWT_SECRET: 'local-development-secret',
  JWT_EXPIRES_IN: '15m',
  AGENT_RECOVERY_ENCRYPTION_KEY: recoveryKey,
};

const validProductionEnvironment = {
  NODE_ENV: 'production',
  DATABASE_URL:
    'postgresql://beta_user:beta_password@db.example.test:5432/vorqara',
  JWT_SECRET: 'production-jwt-secret-with-at-least-32-bytes',
  JWT_EXPIRES_IN: '15m',
  AGENT_RECOVERY_ENCRYPTION_KEY: recoveryKey,
  ALLOWED_ORIGINS: 'https://dashboard.example.test',
  TLS_TERMINATED_AT_TRUSTED_EDGE: 'true',
};

describe('startup environment validation', () => {
  it('accepts explicit development configuration and returns local CORS origins', () => {
    const config = validateStartupEnvironment(validDevelopmentEnvironment);

    expect(config.ALLOWED_ORIGINS).toEqual([
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:5173',
    ]);
  });

  it('accepts valid production configuration with explicit HTTPS origins and TLS edge', () => {
    const config = validateStartupEnvironment(validProductionEnvironment);

    expect(config.ALLOWED_ORIGINS).toEqual(['https://dashboard.example.test']);
  });

  it.each([
    [{ ...validProductionEnvironment, NODE_ENV: undefined }, 'NODE_ENV'],
    [{ ...validProductionEnvironment, NODE_ENV: 'staging' }, 'NODE_ENV'],
    [
      { ...validProductionEnvironment, DATABASE_URL: undefined },
      'DATABASE_URL',
    ],
    [
      {
        ...validProductionEnvironment,
        DATABASE_URL: 'postgresql://private-user:private-password',
      },
      'DATABASE_URL',
    ],
    [{ ...validProductionEnvironment, JWT_SECRET: undefined }, 'JWT_SECRET'],
    [{ ...validProductionEnvironment, JWT_SECRET: 'too-short' }, 'JWT_SECRET'],
    [
      { ...validProductionEnvironment, JWT_EXPIRES_IN: undefined },
      'JWT_EXPIRES_IN',
    ],
    [
      { ...validProductionEnvironment, JWT_EXPIRES_IN: 'Infinity' },
      'JWT_EXPIRES_IN',
    ],
    [
      { ...validProductionEnvironment, AGENT_RECOVERY_ENCRYPTION_KEY: '' },
      'AGENT_RECOVERY_ENCRYPTION_KEY',
    ],
    [
      {
        ...validProductionEnvironment,
        AGENT_RECOVERY_ENCRYPTION_KEY: `${recoveryKey} `,
      },
      'AGENT_RECOVERY_ENCRYPTION_KEY',
    ],
    [
      { ...validProductionEnvironment, ALLOWED_ORIGINS: undefined },
      'ALLOWED_ORIGINS',
    ],
    [
      { ...validProductionEnvironment, ALLOWED_ORIGINS: '*' },
      'ALLOWED_ORIGINS',
    ],
    [
      {
        ...validProductionEnvironment,
        ALLOWED_ORIGINS: 'http://dashboard.example.test',
      },
      'ALLOWED_ORIGINS',
    ],
    [
      {
        ...validProductionEnvironment,
        TLS_TERMINATED_AT_TRUSTED_EDGE: undefined,
      },
      'TLS_TERMINATED_AT_TRUSTED_EDGE',
    ],
  ])('rejects invalid production configuration for %s', (environment, name) => {
    expect(() => validateStartupEnvironment(environment)).toThrow(name);
  });

  it('does not include database credentials in validation errors', () => {
    const secretUrl = 'postgresql://private-user:private-password';
    let thrown: unknown;

    try {
      validateStartupEnvironment({
        ...validProductionEnvironment,
        DATABASE_URL: secretUrl,
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).not.toContain('private-user');
    expect((thrown as Error).message).not.toContain('private-password');
  });
});
