process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  'postgresql://127.0.0.1:1/vorqara_e2e_test?schema=public';
process.env.JWT_SECRET = 'e2e-only-jwt-secret-not-for-other-environments';
process.env.JWT_EXPIRES_IN = '15m';
process.env.AGENT_RECOVERY_ENCRYPTION_KEY = Buffer.alloc(32, 0x45).toString(
  'base64',
);
