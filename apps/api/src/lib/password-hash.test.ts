import { describe, expect, it } from 'vitest';

import {
  consumePasswordVerificationTime,
  hashPassword,
  verifyPasswordHash,
} from './password-hash.js';

describe('password hash', () => {
  it('hashes and verifies passwords', async () => {
    const passwordHash = await hashPassword('S3cure passphrase!!');

    await expect(
      verifyPasswordHash('S3cure passphrase!!', passwordHash),
    ).resolves.toBe(true);
    await expect(
      verifyPasswordHash('wrong-password', passwordHash),
    ).resolves.toBe(false);
  });

  it('normalizes unicode before deriving the key', async () => {
    const composed = 'Cafe\u0301S3curePassphrase';
    const normalized = 'Caf\u00e9S3curePassphrase';
    const passwordHash = await hashPassword(composed);

    await expect(verifyPasswordHash(normalized, passwordHash)).resolves.toBe(
      true,
    );
  });

  it('consumes comparable work for unknown accounts', async () => {
    await expect(
      consumePasswordVerificationTime('S3cure passphrase!!'),
    ).resolves.toBeUndefined();
  });
});
