import { parseUserJwtExpiration } from '../modules/auth/auth.module';
import { validateRecoveryEncryptionKey } from '../modules/agent-auth/credential-recovery.crypto';

const developmentOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
];

const supportedNodeEnvironments = new Set([
  'development',
  'test',
  'production',
]);

function requiredString(
  environment: Record<string, unknown>,
  name: string,
): string {
  const value = environment[name];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${name} must be explicitly configured.`);
  }
  return value;
}

function validateDatabaseUrl(value: string): void {
  try {
    if (value !== value.trim()) {
      throw new Error();
    }

    const url = new URL(value);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.pathname.slice(1)
    ) {
      throw new Error();
    }
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
}

function parseAllowedOrigins(value: unknown, production: boolean): string[] {
  if (typeof value !== 'string' || value.trim().length === 0) {
    if (production) {
      throw new Error('ALLOWED_ORIGINS must be configured in production.');
    }
    return developmentOrigins;
  }

  const entries = value.split(',').map((origin) => origin.trim());
  if (entries.some((origin) => origin.length === 0 || origin === '*')) {
    throw new Error(
      'ALLOWED_ORIGINS must contain explicit origins, not a wildcard.',
    );
  }

  return entries.map((origin) => {
    try {
      const parsed = new URL(origin);
      if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        !parsed.hostname ||
        parsed.username ||
        parsed.password ||
        (parsed.pathname !== '' && parsed.pathname !== '/') ||
        parsed.search ||
        parsed.hash ||
        (production && parsed.protocol !== 'https:')
      ) {
        throw new Error();
      }
      return parsed.origin;
    } catch {
      throw new Error(
        production
          ? 'ALLOWED_ORIGINS must contain valid HTTPS origins only.'
          : 'ALLOWED_ORIGINS must contain valid HTTP or HTTPS origins.',
      );
    }
  });
}

export function validateStartupEnvironment(
  environment: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnvironment = requiredString(environment, 'NODE_ENV');
  if (!supportedNodeEnvironments.has(nodeEnvironment)) {
    throw new Error('NODE_ENV must be development, test, or production.');
  }

  const production = nodeEnvironment === 'production';
  const databaseUrl = requiredString(environment, 'DATABASE_URL');
  validateDatabaseUrl(databaseUrl);

  const jwtSecret = requiredString(environment, 'JWT_SECRET');
  if (production && Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be at least 32 bytes in production.');
  }

  parseUserJwtExpiration(requiredString(environment, 'JWT_EXPIRES_IN'));
  validateRecoveryEncryptionKey(
    requiredString(environment, 'AGENT_RECOVERY_ENCRYPTION_KEY'),
  );

  if (production && environment.TLS_TERMINATED_AT_TRUSTED_EDGE !== 'true') {
    throw new Error(
      'TLS_TERMINATED_AT_TRUSTED_EDGE must be true in production.',
    );
  }

  const allowedOrigins = parseAllowedOrigins(
    environment.ALLOWED_ORIGINS,
    production,
  );

  return {
    ...environment,
    ALLOWED_ORIGINS: allowedOrigins,
  };
}
