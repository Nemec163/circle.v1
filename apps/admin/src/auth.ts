import { cookies } from 'next/headers';

export const ADMIN_SESSION_COOKIE = 'circle_admin_session';
export const ADMIN_OAUTH_STATE_COOKIE = 'circle_admin_oauth_state';
export const DEFAULT_ADMIN_REDIRECT_PATH = '/moderation';
const DEFAULT_ADMIN_PUBLIC_BASE_URL = 'http://localhost:3000';

const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8;
const ADMIN_OAUTH_STATE_TTL_MS = 10 * 60 * 1_000;
const unsafeAdminSecrets = new Set([
  '',
  'change-me',
  'circle-admin-stub-secret',
]);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type AdminSessionPayload = {
  email: string;
  issuedAt: number;
};

type AdminOAuthStatePayload = {
  issuedAt: number;
  nextPath: string;
  state: string;
};

export function isStubAuthEnabled(): boolean {
  return (
    process.env.ADMIN_AUTH_MODE === 'stub' &&
    isStubAuthSurfaceAllowed() &&
    hasSafeAdminSessionSecret()
  );
}

export function isOAuthAuthEnabled(): boolean {
  return (
    process.env.ADMIN_AUTH_MODE === 'oauth' &&
    hasSafeAdminSessionSecret() &&
    hasGoogleOAuthCredentials() &&
    hasAdminIdentityAllowlist()
  );
}

export function hasSafeAdminSessionSecret(): boolean {
  const secret = getAdminSessionSecret();
  return secret.length >= 32 && !unsafeAdminSecrets.has(secret);
}

function isSafeAdminSessionSecret(secret: string | null | undefined) {
  const normalizedSecret = secret?.trim() ?? '';
  return (
    normalizedSecret.length >= 32 && !unsafeAdminSecrets.has(normalizedSecret)
  );
}

export function normalizeAdminEmail(value: string | null | undefined) {
  const email = value?.trim().toLowerCase() ?? '';

  if (
    email.length === 0 ||
    email.length > 320 ||
    !email.includes('@') ||
    email.startsWith('@') ||
    email.endsWith('@')
  ) {
    return null;
  }

  return email;
}

export function sanitizeAdminRedirectPath(value: string | null | undefined) {
  const nextPath = value?.trim() ?? '';

  if (!nextPath.startsWith('/') || nextPath.startsWith('//')) {
    return DEFAULT_ADMIN_REDIRECT_PATH;
  }

  return nextPath;
}

export function shouldUseSecureAdminCookie(request: {
  headers: { get(name: string): string | null };
  url: string;
}) {
  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();

  if (forwardedProto) {
    return forwardedProto === 'https';
  }

  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getAdminPublicBaseUrl(request: {
  headers: { get(name: string): string | null };
  url: string;
}) {
  const configuredBaseUrl = process.env.ADMIN_PUBLIC_BASE_URL?.trim();

  if (configuredBaseUrl) {
    try {
      return new URL(configuredBaseUrl).origin;
    } catch {
      // Fall through to proxy-derived detection.
    }
  }

  const forwardedHost = request.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim();
  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();

  if (forwardedHost) {
    return `${forwardedProto === 'https' ? 'https' : 'http'}://${forwardedHost}`;
  }

  try {
    return new URL(request.url).origin;
  } catch {
    return DEFAULT_ADMIN_PUBLIC_BASE_URL;
  }
}

export function buildAdminRedirectUrl(
  request: {
    headers: { get(name: string): string | null };
    url: string;
  },
  path: string,
) {
  return new URL(path, getAdminPublicBaseUrl(request));
}

export function buildGoogleAdminOAuthUrl(
  request: {
    headers: { get(name: string): string | null };
    url: string;
  },
  state: string,
) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', getGoogleClientId());
  url.searchParams.set('redirect_uri', getGoogleOAuthRedirectUri(request));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');

  const hostedDomain = getAllowedGoogleDomain();
  if (hostedDomain) {
    url.searchParams.set('hd', hostedDomain);
  }

  return url;
}

function getGoogleOAuthRedirectUri(request: {
  headers: { get(name: string): string | null };
  url: string;
}) {
  return new URL('/api/auth/google/callback', getAdminPublicBaseUrl(request))
    .href;
}

export function getGoogleOAuthTokenRequestBody(
  request: {
    headers: { get(name: string): string | null };
    url: string;
  },
  code: string,
) {
  return new URLSearchParams({
    client_id: getGoogleClientId(),
    client_secret: getGoogleClientSecret(),
    code,
    grant_type: 'authorization_code',
    redirect_uri: getGoogleOAuthRedirectUri(request),
  });
}

export function getGoogleClientId() {
  return process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
}

export function isAdminGoogleIdentityAllowed(params: {
  email: string | null | undefined;
  emailVerified: boolean;
  hostedDomain?: string | null;
}) {
  const email = normalizeAdminEmail(params.email);

  if (!params.emailVerified || !email) {
    return false;
  }

  if (getAllowedAdminEmails().has(email)) {
    return true;
  }

  const allowedDomain = getAllowedGoogleDomain();

  if (!allowedDomain) {
    return false;
  }

  const emailDomain = email.split('@')[1] ?? '';
  const hostedDomain = params.hostedDomain?.trim().toLowerCase() ?? '';

  return emailDomain === allowedDomain && hostedDomain === allowedDomain;
}

export async function createAdminSessionCookieValue(email: string) {
  if (!isStubAuthEnabled()) {
    throw new Error(
      'Stub admin auth can only issue sessions in explicit local development mode.',
    );
  }

  return createSignedAdminSessionCookieValue(email, 'stub auth');
}

export async function createOAuthAdminSessionCookieValue(email: string) {
  if (!isOAuthAuthEnabled()) {
    throw new Error(
      'OAuth admin auth requires ADMIN_AUTH_MODE=oauth, safe session secret, Google credentials, and an email/domain allowlist.',
    );
  }

  if (!isAdminEmailAllowed(email)) {
    throw new Error('Admin email is not allowlisted.');
  }

  return createSignedAdminSessionCookieValue(email, 'OAuth admin auth');
}

export async function createAdminOAuthStateCookieValue(input: {
  nextPath: string;
  state: string;
}) {
  const payload = encodeBase64Url(
    JSON.stringify({
      issuedAt: Date.now(),
      nextPath: sanitizeAdminRedirectPath(input.nextPath),
      state: input.state,
    } satisfies AdminOAuthStatePayload),
  );
  const signature = await signValue(payload, getAdminSessionSecret());

  return `${payload}.${signature}`;
}

export async function readAdminOAuthStateCookie(
  value: string | null | undefined,
) {
  if (!value || !hasSafeAdminSessionSecret()) {
    return null;
  }

  const [payload, signature, ...rest] = value.split('.');

  if (!payload || !signature || rest.length > 0) {
    return null;
  }

  if (!(await verifyValue(payload, signature, getAdminSessionSecret()))) {
    return null;
  }

  const parsedPayload = parseOAuthStatePayload(payload);

  if (!parsedPayload) {
    return null;
  }

  const stateAgeMs = Date.now() - parsedPayload.issuedAt;

  if (stateAgeMs < 0 || stateAgeMs > ADMIN_OAUTH_STATE_TTL_MS) {
    return null;
  }

  return {
    nextPath: sanitizeAdminRedirectPath(parsedPayload.nextPath),
    state: parsedPayload.state,
  };
}

async function createSignedAdminSessionCookieValue(
  email: string,
  authModeDescription: string,
) {
  const normalizedEmail = normalizeAdminEmail(email);

  if (!normalizedEmail) {
    throw new Error('Admin session email must be a valid email address.');
  }

  const secret = getAdminSessionSecret();

  if (!isSafeAdminSessionSecret(secret)) {
    throw new Error(
      `ADMIN_SESSION_SECRET must be configured with a non-default value before ${authModeDescription} can issue sessions.`,
    );
  }

  const payload = encodeBase64Url(
    JSON.stringify({
      email: normalizedEmail,
      issuedAt: Date.now(),
    } satisfies AdminSessionPayload),
  );
  const signature = await signValue(payload, secret);

  return `${payload}.${signature}`;
}

export async function readAdminSessionCookie(value: string | null | undefined) {
  if (!value || !hasSafeAdminSessionSecret()) {
    return null;
  }

  const [payload, signature, ...rest] = value.split('.');

  if (!payload || !signature || rest.length > 0) {
    return null;
  }

  const secret = getAdminSessionSecret();
  const isValid = await verifyValue(payload, signature, secret);

  if (!isValid) {
    return null;
  }

  const parsedPayload = parsePayload(payload);

  if (!parsedPayload) {
    return null;
  }

  const sessionAgeMs = Date.now() - parsedPayload.issuedAt;

  if (sessionAgeMs < 0 || sessionAgeMs > ADMIN_SESSION_TTL_SECONDS * 1_000) {
    return null;
  }

  return {
    email: parsedPayload.email,
  };
}

export async function getAdminSession() {
  const cookieStore = await cookies();
  const session = cookieStore.get(ADMIN_SESSION_COOKIE)?.value ?? null;

  return readAdminSessionCookie(session);
}

function getAdminSessionSecret() {
  return process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
}

function getGoogleClientSecret() {
  return process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
}

function hasGoogleOAuthCredentials() {
  return getGoogleClientId().length > 0 && getGoogleClientSecret().length > 0;
}

function getAllowedGoogleDomain() {
  return process.env.ADMIN_ALLOWED_GOOGLE_DOMAIN?.trim().toLowerCase() ?? '';
}

function getAllowedAdminEmails() {
  return new Set(
    (process.env.ADMIN_ALLOWED_EMAILS ?? '')
      .split(',')
      .map((email) => normalizeAdminEmail(email))
      .filter((email): email is string => Boolean(email)),
  );
}

function hasAdminIdentityAllowlist() {
  return (
    getAllowedGoogleDomain().length > 0 || getAllowedAdminEmails().size > 0
  );
}

function isAdminEmailAllowed(email: string) {
  return isAdminGoogleIdentityAllowed({
    email,
    emailVerified: true,
    hostedDomain: getAllowedGoogleDomain(),
  });
}

function isStubAuthSurfaceAllowed() {
  if (process.env.ADMIN_ALLOW_PUBLIC_STUB_AUTH === 'true') {
    return true;
  }

  return isLocalDevelopmentAdminSurface();
}

function isLocalDevelopmentAdminSurface() {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }

  const configuredBaseUrl = process.env.ADMIN_PUBLIC_BASE_URL?.trim();

  if (!configuredBaseUrl) {
    return false;
  }

  try {
    const hostname = new URL(configuredBaseUrl).hostname.toLowerCase();

    return (
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
    );
  } catch {
    return false;
  }
}

async function signValue(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    {
      name: 'HMAC',
      hash: 'SHA-256',
    },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(value),
  );

  return encodeBytes(new Uint8Array(signature));
}

async function verifyValue(value: string, signature: string, secret: string) {
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      {
        name: 'HMAC',
        hash: 'SHA-256',
      },
      false,
      ['verify'],
    );

    return await crypto.subtle.verify(
      'HMAC',
      key,
      decodeBytes(signature),
      encoder.encode(value),
    );
  } catch {
    return false;
  }
}

function parsePayload(payload: string): AdminSessionPayload | null {
  try {
    const value = JSON.parse(
      decodeBase64Url(payload),
    ) as Partial<AdminSessionPayload>;
    const email = normalizeAdminEmail(
      typeof value.email === 'string' ? value.email : null,
    );

    if (
      !email ||
      typeof value.issuedAt !== 'number' ||
      !Number.isFinite(value.issuedAt)
    ) {
      return null;
    }

    return {
      email,
      issuedAt: value.issuedAt,
    };
  } catch {
    return null;
  }
}

function parseOAuthStatePayload(
  payload: string,
): AdminOAuthStatePayload | null {
  try {
    const value = JSON.parse(
      decodeBase64Url(payload),
    ) as Partial<AdminOAuthStatePayload>;

    if (
      typeof value.issuedAt !== 'number' ||
      !Number.isFinite(value.issuedAt) ||
      typeof value.nextPath !== 'string' ||
      typeof value.state !== 'string' ||
      value.state.length < 16
    ) {
      return null;
    }

    return {
      issuedAt: value.issuedAt,
      nextPath: value.nextPath,
      state: value.state,
    };
  } catch {
    return null;
  }
}

function encodeBase64Url(value: string) {
  return encodeBytes(encoder.encode(value));
}

function decodeBase64Url(value: string) {
  return decoder.decode(decodeBytes(value));
}

function encodeBytes(bytes: Uint8Array) {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join(
    '',
  );

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function decodeBytes(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4 || 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));

  if (encodeBytes(bytes) !== value) {
    throw new Error('Invalid base64url encoding.');
  }

  return bytes;
}
