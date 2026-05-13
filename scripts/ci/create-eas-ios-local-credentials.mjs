#!/usr/bin/env node

import { execFile } from 'node:child_process';
import { createSign, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);

const repoRoot = path.resolve(import.meta.dirname, '../..');
const mobileRoot = path.join(repoRoot, 'apps/mobile');
const certsDir = path.join(mobileRoot, 'ios/certs');
const bundleIdentifier =
  process.env.IOS_BUNDLE_IDENTIFIER?.trim() || 'com.nmc.circle.qa';
const bundleName = process.env.IOS_BUNDLE_NAME?.trim() || 'Circle QA';
const profileName = `${bundleName} App Store ${new Date()
  .toISOString()
  .replace(/[-:T.Z]/g, '')
  .slice(0, 14)}`;
const allowDistributionCertificateRotation = parseBooleanEnv(
  'IOS_ALLOW_DISTRIBUTION_CERT_ROTATION',
);
const maxDistributionCertificateRevocations = parsePositiveIntegerEnv(
  'IOS_DISTRIBUTION_CERT_ROTATION_MAX_REVOKE',
  1,
);
const distributionCertificateLimit = parsePositiveIntegerEnv(
  'IOS_DISTRIBUTION_CERT_LIMIT',
  3,
);

const keyId = requireEnv('EXPO_ASC_KEY_ID');
const issuerId = requireEnv('EXPO_ASC_ISSUER_ID');
const apiKey = normalizePrivateKey(requireEnv('EXPO_ASC_API_KEY_P8'));

await mkdir(certsDir, { recursive: true });

const privateKeyPath = path.join(certsDir, 'circle-qa-distribution.key');
const csrPath = path.join(certsDir, 'circle-qa-distribution.csr');
const cerPath = path.join(certsDir, 'circle-qa-distribution.cer');
const pemPath = path.join(certsDir, 'circle-qa-distribution.pem');
const p12Path = path.join(certsDir, 'circle-qa-distribution.p12');
const profilePath = path.join(certsDir, 'circle-qa-appstore.mobileprovision');
const p12Password = randomBytes(24).toString('base64url');

await execFileAsync('openssl', [
  'req',
  '-new',
  '-newkey',
  'rsa:2048',
  '-nodes',
  '-keyout',
  privateKeyPath,
  '-out',
  csrPath,
  '-subj',
  '/emailAddress=me@nmc.wtf/CN=Circle QA iOS Distribution/C=US',
]);

const bundleId = await ensureBundleId();
await ensureCapability(bundleId, 'PUSH_NOTIFICATIONS');
await ensureCapability(bundleId, 'SIGN_IN_WITH_APPLE');

const certificate = await createCertificateWithLimitRecovery();
await writeFile(
  cerPath,
  Buffer.from(certificate.attributes.certificateContent, 'base64'),
);

const profile = await createProfile(bundleId, certificate.id);
await writeFile(
  profilePath,
  Buffer.from(profile.attributes.profileContent, 'base64'),
);

await execFileAsync('openssl', [
  'x509',
  '-inform',
  'DER',
  '-in',
  cerPath,
  '-out',
  pemPath,
]);

await execFileAsync('openssl', [
  'pkcs12',
  '-export',
  '-legacy',
  '-inkey',
  privateKeyPath,
  '-in',
  pemPath,
  '-out',
  p12Path,
  '-passout',
  `pass:${p12Password}`,
]);

await writeFile(
  path.join(mobileRoot, 'credentials.json'),
  `${JSON.stringify(
    {
      ios: {
        provisioningProfilePath: 'ios/certs/circle-qa-appstore.mobileprovision',
        distributionCertificate: {
          path: 'ios/certs/circle-qa-distribution.p12',
          password: p12Password,
        },
      },
    },
    null,
    2,
  )}\n`,
);

console.log(
  JSON.stringify({
    bundleIdentifier,
    bundleId: bundleId.id,
    certificateId: certificate.id,
    profileId: profile.id,
    profileName,
  }),
);

async function ensureBundleId() {
  const existing = await listBundleIds(bundleIdentifier);
  if (existing) {
    return existing;
  }

  const created = await ascRequest('/v1/bundleIds', {
    method: 'POST',
    body: {
      data: {
        type: 'bundleIds',
        attributes: {
          name: bundleName,
          identifier: bundleIdentifier,
          platform: 'IOS',
        },
      },
    },
  });

  return created.data;
}

async function listBundleIds(identifier) {
  const params = new URLSearchParams({
    'filter[identifier]': identifier,
    'filter[platform]': 'IOS',
    limit: '1',
  });
  const response = await ascRequest(`/v1/bundleIds?${params.toString()}`);

  return response.data?.[0] ?? null;
}

async function ensureCapability(bundleId, capabilityType) {
  try {
    await ascRequest('/v1/bundleIdCapabilities', {
      method: 'POST',
      body: {
        data: {
          type: 'bundleIdCapabilities',
          attributes: {
            capabilityType,
          },
          relationships: {
            bundleId: {
              data: {
                type: 'bundleIds',
                id: bundleId.id,
              },
            },
          },
        },
      },
    });
  } catch (error) {
    if (
      error.status === 409 ||
      String(error.message).includes('ENTITY_ERROR')
    ) {
      return;
    }

    throw error;
  }
}

async function createCertificate() {
  const csrContent = (await readFile(csrPath, 'utf8')).trim();
  const response = await ascRequest('/v1/certificates', {
    method: 'POST',
    body: {
      data: {
        type: 'certificates',
        attributes: {
          certificateType: 'IOS_DISTRIBUTION',
          csrContent,
        },
      },
    },
  });

  return response.data;
}

async function createCertificateWithLimitRecovery() {
  if (allowDistributionCertificateRotation) {
    const certificates = sortCertificatesForRotation(
      await listDistributionCertificates(),
    );
    if (certificates.length >= distributionCertificateLimit) {
      return createCertificateAfterRotating(
        certificates,
        `Apple already has ${certificates.length} current iOS Distribution certificate(s), which meets the configured limit ${distributionCertificateLimit}`,
      );
    }
  }

  try {
    return await createCertificate();
  } catch (error) {
    if (!isCurrentDistributionCertificateLimitError(error)) {
      throw error;
    }

    if (!allowDistributionCertificateRotation) {
      throw new Error(
        'Apple has reached the current iOS Distribution certificate limit. Set IOS_ALLOW_DISTRIBUTION_CERT_ROTATION=true for the QA signing job or rotate signing credentials manually, then rerun.',
      );
    }

    const certificates = sortCertificatesForRotation(
      await listDistributionCertificates(),
    );
    return createCertificateAfterRotating(
      certificates,
      'Apple still reports the current iOS Distribution certificate limit',
    );
  }
}

async function createCertificateAfterRotating(certificates, reason) {
  if (certificates.length === 0) {
    throw new Error(`${reason}, but no current certificates were returned.`);
  }

  const rotationCandidates = certificates.slice(
    0,
    maxDistributionCertificateRevocations,
  );
  console.warn(
    `${reason}. Revoking up to ${rotationCandidates.length} oldest certificate(s) because IOS_ALLOW_DISTRIBUTION_CERT_ROTATION=true.`,
  );

  let retryError = null;
  for (const certificate of rotationCandidates) {
    console.warn(
      `Revoking iOS Distribution certificate ${formatCertificateForLog(certificate)} to free one signing slot.`,
    );
    await deleteCertificate(certificate.id);

    try {
      return await createCertificate();
    } catch (error) {
      if (!isCurrentDistributionCertificateLimitError(error)) {
        throw error;
      }
      retryError = error;
    }
  }

  throw new Error(
    `Apple still reports the current iOS Distribution certificate limit after revoking ${rotationCandidates.length} certificate(s): ${retryError?.message ?? reason}`,
  );
}

async function listDistributionCertificates() {
  const params = new URLSearchParams({
    'filter[certificateType]': 'IOS_DISTRIBUTION',
    limit: '200',
  });
  const response = await ascRequest(`/v1/certificates?${params.toString()}`);

  return response.data ?? [];
}

async function deleteCertificate(certificateId) {
  await ascRequest(`/v1/certificates/${certificateId}`, {
    method: 'DELETE',
  });
}

function sortCertificatesForRotation(certificates) {
  return [...certificates].sort(
    (left, right) =>
      certificateExpirationTime(left) - certificateExpirationTime(right),
  );
}

function certificateExpirationTime(certificate) {
  const expirationTime = Date.parse(
    certificate.attributes?.expirationDate ?? '',
  );

  return Number.isNaN(expirationTime)
    ? Number.MAX_SAFE_INTEGER
    : expirationTime;
}

function formatCertificateForLog(certificate) {
  const attributes = certificate.attributes ?? {};
  const name =
    attributes.displayName ?? attributes.name ?? attributes.certificateType;
  const serialNumber = attributes.serialNumber
    ? `serial ${attributes.serialNumber}`
    : `id ${certificate.id}`;
  const expirationDate = attributes.expirationDate
    ? `expires ${attributes.expirationDate}`
    : 'expiration unknown';

  return `${name ?? 'iOS Distribution'} (${serialNumber}, ${expirationDate})`;
}

function isCurrentDistributionCertificateLimitError(error) {
  return (
    error.status === 409 &&
    String(error.message).includes(
      'current iOS Distribution certificate or a pending certificate request',
    )
  );
}

async function createProfile(bundleId, certificateId) {
  const response = await ascRequest('/v1/profiles', {
    method: 'POST',
    body: {
      data: {
        type: 'profiles',
        attributes: {
          name: profileName,
          profileType: 'IOS_APP_STORE',
        },
        relationships: {
          bundleId: {
            data: {
              type: 'bundleIds',
              id: bundleId.id,
            },
          },
          certificates: {
            data: [
              {
                type: 'certificates',
                id: certificateId,
              },
            ],
          },
        },
      },
    },
  });

  return response.data;
}

async function ascRequest(resourcePath, options = {}) {
  const response = await fetch(
    `https://api.appstoreconnect.apple.com${resourcePath}`,
    {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${createJwt()}`,
        'Content-Type': 'application/json',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    },
  );

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (response.ok) {
    return payload;
  }

  const message =
    payload.errors
      ?.map(
        (error) =>
          `${error.status ?? response.status} ${error.code}: ${error.detail}`,
      )
      .join('; ') ?? `${response.status} ${response.statusText}`;
  const error = new Error(message);
  error.status = response.status;
  error.payload = payload;
  throw error;
}

function createJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: 'ES256',
    kid: keyId,
    typ: 'JWT',
  };
  const payload = {
    iss: issuerId,
    iat: now,
    exp: now + 20 * 60,
    aud: 'appstoreconnect-v1',
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const signer = createSign('sha256');
  signer.update(signingInput);
  signer.end();
  const derSignature = signer.sign(apiKey);
  const joseSignature = derToJoseSignature(derSignature);

  return `${signingInput}.${base64Url(joseSignature)}`;
}

function derToJoseSignature(signature) {
  let offset = 0;
  if (signature[offset++] !== 0x30) {
    throw new Error('Invalid ECDSA signature sequence.');
  }
  const sequenceLength = readDerLength(signature, offset);
  offset = sequenceLength.offset;
  if (offset + sequenceLength.length !== signature.length) {
    throw new Error('Invalid ECDSA signature length.');
  }

  const r = readDerInteger(signature, offset);
  offset = r.offset;
  const s = readDerInteger(signature, offset);

  return Buffer.concat([toPaddedInteger(r.value), toPaddedInteger(s.value)]);
}

function readDerLength(buffer, offset) {
  const first = buffer[offset++];
  if (first < 0x80) {
    return { length: first, offset };
  }

  const bytes = first & 0x7f;
  let length = 0;
  for (let index = 0; index < bytes; index += 1) {
    length = (length << 8) | buffer[offset++];
  }

  return { length, offset };
}

function readDerInteger(buffer, offset) {
  if (buffer[offset++] !== 0x02) {
    throw new Error('Invalid ECDSA integer.');
  }

  const integerLength = readDerLength(buffer, offset);
  offset = integerLength.offset;

  return {
    value: buffer.subarray(offset, offset + integerLength.length),
    offset: offset + integerLength.length,
  };
}

function toPaddedInteger(value) {
  let normalized = value;
  while (normalized.length > 0 && normalized[0] === 0) {
    normalized = normalized.subarray(1);
  }
  if (normalized.length > 32) {
    throw new Error('Invalid ECDSA integer size.');
  }

  return Buffer.concat([Buffer.alloc(32 - normalized.length), normalized]);
}

function base64UrlJson(value) {
  return base64Url(Buffer.from(JSON.stringify(value)));
}

function base64Url(value) {
  return Buffer.from(value)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/u, '');
}

function normalizePrivateKey(value) {
  return value.replaceAll('\\n', '\n').trim();
}

function parseBooleanEnv(name) {
  return process.env[name]?.trim().toLowerCase() === 'true';
}

function parsePositiveIntegerEnv(name, fallback) {
  const value = process.env[name]?.trim();
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required.`);
  }

  return value;
}
