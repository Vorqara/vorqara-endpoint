import {
  decryptRecoverySecret,
  encryptRecoverySecret,
  validateRecoveryEncryptionKey,
} from './credential-recovery.crypto';

describe('credential recovery encryption configuration', () => {
  const originalKey = process.env.AGENT_RECOVERY_ENCRYPTION_KEY;
  const validKey = Buffer.alloc(32, 0x42).toString('base64');

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.AGENT_RECOVERY_ENCRYPTION_KEY;
    } else {
      process.env.AGENT_RECOVERY_ENCRYPTION_KEY = originalKey;
    }
  });

  it('accepts canonical base64 for exactly 32 bytes', () => {
    expect(() => validateRecoveryEncryptionKey(validKey)).not.toThrow();
  });

  it.each([
    undefined,
    '',
    '   ',
    'invalid-base64!',
    Buffer.alloc(31).toString('base64'),
    Buffer.alloc(33).toString('base64'),
    validKey.slice(0, -1),
  ])('rejects invalid recovery key values: %s', (key) => {
    expect(() => validateRecoveryEncryptionKey(key)).toThrow(
      'AGENT_RECOVERY_ENCRYPTION_KEY',
    );
  });

  it('retains the existing secret encryption and decryption behavior', () => {
    process.env.AGENT_RECOVERY_ENCRYPTION_KEY = validKey;
    const encrypted = encryptRecoverySecret('test-replacement-secret');

    expect(decryptRecoverySecret(encrypted)).toBe('test-replacement-secret');
  });
});
