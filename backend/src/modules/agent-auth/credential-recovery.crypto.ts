import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { InternalServerErrorException } from '@nestjs/common';

const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;

function parseRecoveryKey(encoded: string | undefined): Buffer {
  if (!encoded) {
    throw new Error('AGENT_RECOVERY_ENCRYPTION_KEY is required.');
  }

  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    throw new Error(
      'AGENT_RECOVERY_ENCRYPTION_KEY must be canonical base64 for exactly 32 bytes.',
    );
  }

  return key;
}

export function validateRecoveryEncryptionKey(
  encoded: string | undefined,
): void {
  parseRecoveryKey(encoded);
}

function recoveryKey(): Buffer {
  const encoded = process.env.AGENT_RECOVERY_ENCRYPTION_KEY;
  if (!encoded) {
    throw new InternalServerErrorException(
      'Agent credential recovery is not configured.',
    );
  }

  try {
    return parseRecoveryKey(encoded);
  } catch {
    throw new InternalServerErrorException(
      'Agent credential recovery key must be canonical base64 for 32 bytes.',
    );
  }
}

export function encryptRecoverySecret(secret: string): string {
  const nonce = randomBytes(NONCE_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', recoveryKey(), nonce);
  const ciphertext = Buffer.concat([
    cipher.update(secret, 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
    'base64',
  );
}

export function decryptRecoverySecret(value: string): string {
  const packed = Buffer.from(value, 'base64');
  if (packed.length <= NONCE_LENGTH + TAG_LENGTH) {
    throw new InternalServerErrorException(
      'Stored agent credential recovery data is invalid.',
    );
  }

  const nonce = packed.subarray(0, NONCE_LENGTH);
  const tag = packed.subarray(NONCE_LENGTH, NONCE_LENGTH + TAG_LENGTH);
  const ciphertext = packed.subarray(NONCE_LENGTH + TAG_LENGTH);
  try {
    const decipher = createDecipheriv('aes-256-gcm', recoveryKey(), nonce);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new InternalServerErrorException(
      'Stored agent credential recovery data could not be decrypted.',
    );
  }
}
