import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';

const PASSWORD_HASH_SCHEME = 'scrypt-v1';
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_KEY_BYTES = 64;
const PASSWORD_SCRYPT_N = 1 << 14;
const PASSWORD_SCRYPT_R = 8;
const PASSWORD_SCRYPT_P = 1;
const PASSWORD_SCRYPT_MAXMEM = 64 * 1024 * 1024;

export async function consumePasswordVerificationTime(password: string) {
  await derivePasswordKey(normalizePassword(password), Buffer.alloc(16, 0), {
    keyLength: PASSWORD_KEY_BYTES,
    n: PASSWORD_SCRYPT_N,
    p: PASSWORD_SCRYPT_P,
    r: PASSWORD_SCRYPT_R,
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(PASSWORD_SALT_BYTES);
  const normalizedPassword = normalizePassword(password);
  const key = await derivePasswordKey(normalizedPassword, salt, {
    keyLength: PASSWORD_KEY_BYTES,
    n: PASSWORD_SCRYPT_N,
    p: PASSWORD_SCRYPT_P,
    r: PASSWORD_SCRYPT_R,
  });

  return [
    PASSWORD_HASH_SCHEME,
    PASSWORD_SCRYPT_N,
    PASSWORD_SCRYPT_R,
    PASSWORD_SCRYPT_P,
    PASSWORD_KEY_BYTES,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

export async function verifyPasswordHash(password: string, storedHash: string) {
  const parsedHash = parsePasswordHash(storedHash);

  if (!parsedHash) {
    return false;
  }

  const derivedKey = await derivePasswordKey(
    normalizePassword(password),
    parsedHash.salt,
    {
      keyLength: parsedHash.keyLength,
      n: parsedHash.n,
      p: parsedHash.p,
      r: parsedHash.r,
    },
  );

  if (derivedKey.length !== parsedHash.hash.length) {
    return false;
  }

  return timingSafeEqual(derivedKey, parsedHash.hash);
}

type ParsedPasswordHash = {
  hash: Buffer;
  keyLength: number;
  n: number;
  p: number;
  r: number;
  salt: Buffer;
};

async function derivePasswordKey(
  password: string,
  salt: Buffer,
  options: {
    keyLength: number;
    n: number;
    p: number;
    r: number;
  },
) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      options.keyLength,
      {
        N: options.n,
        maxmem: PASSWORD_SCRYPT_MAXMEM,
        p: options.p,
        r: options.r,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(derivedKey as Buffer);
      },
    );
  });
}

function normalizePassword(password: string) {
  // Avoid platform-specific composed/decomposed Unicode mismatches.
  return password.normalize('NFKC');
}

function parsePasswordHash(storedHash: string): ParsedPasswordHash | null {
  const parts = storedHash.split('$');

  if (parts.length !== 7 || parts[0] !== PASSWORD_HASH_SCHEME) {
    return null;
  }

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const keyLength = Number(parts[4]);

  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    !Number.isInteger(keyLength) ||
    n < 2 ||
    r < 1 ||
    p < 1 ||
    keyLength < 32
  ) {
    return null;
  }

  try {
    return {
      hash: Buffer.from(parts[6], 'base64'),
      keyLength,
      n,
      p,
      r,
      salt: Buffer.from(parts[5], 'base64'),
    };
  } catch {
    return null;
  }
}
