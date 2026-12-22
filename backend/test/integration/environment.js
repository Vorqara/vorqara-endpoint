delete process.env.DATABASE_URL;

const integrationDatabaseUrl = process.env.INTEGRATION_DATABASE_URL;
if (!integrationDatabaseUrl) {
  throw new Error(
    'INTEGRATION_DATABASE_URL is required for PostgreSQL integration tests.',
  );
}

let parsedUrl;
try {
  parsedUrl = new URL(integrationDatabaseUrl);
} catch {
  throw new Error('INTEGRATION_DATABASE_URL must be a valid PostgreSQL URL.');
}

if (
  !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
  parsedUrl.hostname !== '127.0.0.1' ||
  parsedUrl.port !== '55439' ||
  parsedUrl.pathname !== '/vorqara_rehearsal'
) {
  throw new Error(
    'Integration tests are restricted to 127.0.0.1:55439/vorqara_rehearsal.',
  );
}

process.env.DATABASE_URL = integrationDatabaseUrl;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'vorqara-integration-only-jwt-secret';
process.env.JWT_EXPIRES_IN = '15m';
process.env.AGENT_RECOVERY_ENCRYPTION_KEY = Buffer.alloc(32, 0x73).toString(
  'base64',
);
