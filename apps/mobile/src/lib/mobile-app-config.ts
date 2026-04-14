export function resolveMobileApiBaseUrl(options: {
  expoConfigApiBaseUrl?: unknown;
  envApiBaseUrl?: string | null | undefined;
}) {
  const envBaseUrl = normalizeBaseUrl(options.envApiBaseUrl);

  if (envBaseUrl) {
    return envBaseUrl;
  }

  const configBaseUrl = normalizeBaseUrl(options.expoConfigApiBaseUrl);

  if (configBaseUrl) {
    return configBaseUrl;
  }

  return 'http://localhost:3001';
}

export function resolveMobileSentryEnvironment(appVariant: unknown) {
  return typeof appVariant === 'string' && appVariant.trim().length > 0
    ? appVariant.trim()
    : undefined;
}

function normalizeBaseUrl(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.replace(/\/$/, '') : null;
}
