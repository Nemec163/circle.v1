import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { ROOT_DIR, parseEnvFile } from './local-dev.mjs';

const DEFAULT_TARGET = 30;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_WAIT_MS = 180_000;
const ENV_FILE_NAME = '.env.vps.dev';
const supportedClipExtensions = new Set(['.m4v', '.mov', '.mp4', '.webm']);
const REVIEWED_SEED_PREFLIGHT_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

export function parseSeedInventoryArgs(argv) {
  const args = {
    dryRun: false,
    force: false,
    publishReviewed: false,
    seedDir: null,
    target: DEFAULT_TARGET,
    pollMs: DEFAULT_POLL_MS,
    waitMs: DEFAULT_WAIT_MS,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--') {
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      return {
        ...args,
        help: true,
      };
    }

    if (arg === '--dry-run') {
      args.dryRun = true;
      continue;
    }

    if (arg === '--force') {
      args.force = true;
      continue;
    }

    if (arg === '--publish-reviewed') {
      args.publishReviewed = true;
      continue;
    }

    if (arg === '--dir') {
      args.seedDir = readRequiredValue(argv, (index += 1), arg);
      continue;
    }

    if (arg.startsWith('--dir=')) {
      args.seedDir = arg.slice('--dir='.length);
      continue;
    }

    if (arg === '--target') {
      args.target = readPositiveInteger(
        readRequiredValue(argv, (index += 1), arg),
        arg,
      );
      continue;
    }

    if (arg.startsWith('--target=')) {
      args.target = readPositiveInteger(
        arg.slice('--target='.length),
        '--target',
      );
      continue;
    }

    if (arg === '--poll-ms') {
      args.pollMs = readPositiveInteger(
        readRequiredValue(argv, (index += 1), arg),
        arg,
      );
      continue;
    }

    if (arg.startsWith('--poll-ms=')) {
      args.pollMs = readPositiveInteger(
        arg.slice('--poll-ms='.length),
        '--poll-ms',
      );
      continue;
    }

    if (arg === '--wait-ms') {
      args.waitMs = readPositiveInteger(
        readRequiredValue(argv, (index += 1), arg),
        arg,
      );
      continue;
    }

    if (arg.startsWith('--wait-ms=')) {
      args.waitMs = readPositiveInteger(
        arg.slice('--wait-ms='.length),
        '--wait-ms',
      );
      continue;
    }

    if (!arg.startsWith('-') && args.seedDir === null) {
      args.seedDir = arg;
      continue;
    }

    throw new Error(`Unknown seed inventory option: ${arg}`);
  }

  return args;
}

export function resolveSeedInventoryConfig({
  args,
  env = process.env,
  envFile = {},
  rootDir = ROOT_DIR,
}) {
  const mergedEnv = {
    ...envFile,
    ...env,
  };
  const apiBaseUrl = normalizeBaseUrl(
    mergedEnv.CIRCLE_API_BASE_URL ??
      mergedEnv.VPS_PUBLIC_API_BASE_URL ??
      mergedEnv.API_BASE_URL,
  );
  const adminSecret =
    mergedEnv.CIRCLE_ADMIN_SECRET ?? mergedEnv.ADMIN_SESSION_SECRET ?? '';
  const adminActor =
    mergedEnv.CIRCLE_ADMIN_ACTOR ?? 'seed-inventory@circle.local';
  const seedDir = args.seedDir ? path.resolve(rootDir, args.seedDir) : null;

  const missing = [];

  if (!apiBaseUrl) {
    missing.push('CIRCLE_API_BASE_URL or VPS_PUBLIC_API_BASE_URL');
  }

  if (!adminSecret) {
    missing.push('CIRCLE_ADMIN_SECRET or ADMIN_SESSION_SECRET');
  }

  if (!seedDir) {
    missing.push('--dir <seed-clip-directory>');
  }

  if (missing.length > 0) {
    throw new Error(`Missing seed inventory config: ${missing.join(', ')}`);
  }

  return {
    adminActor,
    adminSecret,
    apiBaseUrl,
    dryRun: args.dryRun,
    force: args.force,
    pollMs: args.pollMs,
    publishReviewed: args.publishReviewed,
    seedDir,
    target: args.target,
    waitMs: args.waitMs,
  };
}

export function isSupportedSeedClipFile(fileName) {
  return supportedClipExtensions.has(path.extname(fileName).toLowerCase());
}

export async function collectSeedClipFiles(seedDir) {
  const entries = await readdir(seedDir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && isSupportedSeedClipFile(entry.name))
    .map((entry) => path.join(seedDir, entry.name))
    .sort((left, right) => left.localeCompare(right));
}

export function buildSeedInventoryPlan({
  currentInventoryCount,
  files,
  force,
  target,
}) {
  const missingCount = Math.max(0, target - currentInventoryCount);
  const selectedFiles = force ? files : files.slice(0, missingCount);

  return {
    currentInventoryCount,
    missingCount,
    selectedFiles,
    target,
    willUploadCount: selectedFiles.length,
  };
}

export function buildDirectUploadHeaders({
  apiBaseUrl,
  sessionToken,
  uploadUrl,
  contentType,
}) {
  const sameOrigin = isSameOrigin(uploadUrl, apiBaseUrl);

  return {
    'Content-Type': contentType,
    ...(sameOrigin ? { Authorization: `Bearer ${sessionToken}` } : {}),
  };
}

export function inferVideoContentType(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case '.mov':
      return 'video/quicktime';
    case '.webm':
      return 'video/webm';
    case '.m4v':
    case '.mp4':
    default:
      return 'video/mp4';
  }
}

export function buildReviewedSeedUploadCreateRequest() {
  return {
    preflight: {
      durationSeconds: 2,
      frames: [
        {
          imageBase64: REVIEWED_SEED_PREFLIGHT_IMAGE_BASE64,
          mimeType: 'image/png',
          requestedTimeSeconds: 0,
        },
      ],
    },
  };
}

export async function runSeedInventory(config, deps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleepImpl = deps.sleepImpl ?? sleep;
  const readFileImpl = deps.readFileImpl ?? readFile;

  const files = await collectSeedClipFiles(config.seedDir);

  if (files.length === 0) {
    throw new Error(
      `No supported seed clips found in ${config.seedDir}. Supported: ${[
        ...supportedClipExtensions,
      ].join(', ')}`,
    );
  }

  const before = await getFeedHealth(fetchImpl, config);
  const plan = buildSeedInventoryPlan({
    currentInventoryCount: before.liveInventoryCount,
    files,
    force: config.force,
    target: config.target,
  });

  printPlan(plan, config);

  if (plan.willUploadCount === 0) {
    console.log('Seed inventory already satisfies the target. Nothing to do.');
    return {
      after: before,
      before,
      plan,
      uploaded: [],
    };
  }

  if (config.dryRun) {
    console.log('Dry run only; no uploads were created.');
    return {
      after: before,
      before,
      plan,
      uploaded: [],
    };
  }

  const session = await createSession(fetchImpl, config);
  const uploaded = [];

  for (const filePath of plan.selectedFiles) {
    const result = await uploadSeedClip({
      config,
      fetchImpl,
      filePath,
      readFileImpl,
      sessionToken: session.token,
      sleepImpl,
    });
    uploaded.push(result);
  }

  const after = await getFeedHealth(fetchImpl, config);

  console.log(
    `Seed inventory after import: ${after.liveInventoryCount}/${config.target}.`,
  );

  return {
    after,
    before,
    plan,
    uploaded,
  };
}

async function uploadSeedClip({
  config,
  fetchImpl,
  filePath,
  readFileImpl,
  sessionToken,
  sleepImpl,
}) {
  const fileName = path.basename(filePath);
  console.log(`Creating upload intent for ${fileName}...`);
  const intent = await requestJson(fetchImpl, {
    body: buildReviewedSeedUploadCreateRequest(),
    headers: bearerHeaders(sessionToken),
    method: 'POST',
    url: `${config.apiBaseUrl}/v1/uploads`,
  });
  const body = await readFileImpl(filePath);

  console.log(`Uploading ${fileName} to ${describeUploadTarget(intent)}...`);
  await requestOk(fetchImpl, {
    body,
    headers: buildDirectUploadHeaders({
      apiBaseUrl: config.apiBaseUrl,
      contentType: inferVideoContentType(filePath),
      sessionToken,
      uploadUrl: intent.uploadUrl,
    }),
    method: 'PUT',
    url: intent.uploadUrl,
  });

  await requestJson(fetchImpl, {
    headers: bearerHeaders(sessionToken),
    method: 'POST',
    url: `${config.apiBaseUrl}/v1/uploads/${intent.uploadId}/client-complete`,
  });

  const ready = await waitForUploadReady({
    config,
    fetchImpl,
    sessionToken,
    sleepImpl,
    uploadId: intent.uploadId,
  });

  let moderation = null;

  if (config.publishReviewed) {
    console.log(`Publishing reviewed seed clip ${fileName}...`);
    moderation = await requestJson(fetchImpl, {
      body: { action: 'approve' },
      headers: adminHeaders(config),
      method: 'POST',
      url: `${config.apiBaseUrl}/v1/moderation/uploads/${intent.uploadId}/action`,
    });
  }

  console.log(
    `Seed clip ${fileName} imported as ${intent.uploadId} (${ready.status}, ${ready.moderationStatus}).`,
  );

  return {
    filePath,
    moderation,
    uploadId: intent.uploadId,
    uploadStatus: ready,
  };
}

async function createSession(fetchImpl, config) {
  return requestJson(fetchImpl, {
    method: 'POST',
    url: `${config.apiBaseUrl}/v1/session`,
  });
}

async function getFeedHealth(fetchImpl, config) {
  return requestJson(fetchImpl, {
    headers: adminHeaders(config),
    url: `${config.apiBaseUrl}/v1/moderation/feed-health`,
  });
}

async function waitForUploadReady({
  config,
  fetchImpl,
  sessionToken,
  sleepImpl,
  uploadId,
}) {
  const deadline = Date.now() + config.waitMs;

  while (Date.now() <= deadline) {
    const status = await requestJson(fetchImpl, {
      headers: bearerHeaders(sessionToken),
      url: `${config.apiBaseUrl}/v1/uploads/${uploadId}`,
    });

    if (status.status === 'ready') {
      return status;
    }

    if (status.status === 'failed') {
      throw new Error(
        `Seed upload ${uploadId} failed: ${status.failureCode ?? 'unknown'} ${status.failureMessage ?? ''}`.trim(),
      );
    }

    await sleepImpl(config.pollMs);
  }

  throw new Error(`Timed out waiting for seed upload ${uploadId} to be ready.`);
}

async function requestJson(fetchImpl, request) {
  const response = await fetchImpl(request.url, {
    body: request.body === undefined ? undefined : JSON.stringify(request.body),
    headers: {
      ...(request.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...request.headers,
    },
    method: request.method ?? 'GET',
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(
      `Request failed: ${request.method ?? 'GET'} ${request.url} -> ${response.status} ${text}`,
    );
  }

  return payload;
}

async function requestOk(fetchImpl, request) {
  const response = await fetchImpl(request.url, {
    body: request.body,
    headers: request.headers,
    method: request.method,
  });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(
      `Request failed: ${request.method} ${request.url} -> ${response.status} ${text}`,
    );
  }
}

function printPlan(plan, config) {
  console.log(`Seed clip directory: ${config.seedDir}`);
  console.log(
    `Live inventory: ${plan.currentInventoryCount}/${plan.target}; uploading ${plan.willUploadCount} clip(s).`,
  );
  console.log(
    `Publishing reviewed clips: ${config.publishReviewed ? 'yes' : 'no'}.`,
  );

  for (const filePath of plan.selectedFiles) {
    console.log(`- ${path.basename(filePath)}`);
  }
}

function describeUploadTarget(intent) {
  try {
    const url = new URL(intent.uploadUrl);
    return url.hostname;
  } catch {
    return 'upload target';
  }
}

function adminHeaders(config) {
  return {
    'x-circle-admin-actor': config.adminActor,
    'x-circle-admin-secret': config.adminSecret,
  };
}

function bearerHeaders(sessionToken) {
  return {
    Authorization: `Bearer ${sessionToken}`,
  };
}

function normalizeBaseUrl(value) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim().replace(/\/$/, '')
    : null;
}

function isSameOrigin(uploadUrl, apiBaseUrl) {
  try {
    return new URL(uploadUrl).origin === new URL(apiBaseUrl).origin;
  } catch {
    return false;
  }
}

function readRequiredValue(argv, index, optionName) {
  const value = argv[index];

  if (!value || value.startsWith('-')) {
    throw new Error(`${optionName} requires a value.`);
  }

  return value;
}

function readPositiveInteger(value, optionName) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${optionName} must be a positive integer.`);
  }

  return parsed;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function loadLocalVpsEnv() {
  try {
    return parseEnvFile(
      await readFile(path.join(ROOT_DIR, ENV_FILE_NAME), 'utf8'),
    );
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return {};
    }

    throw error;
  }
}

function printHelp() {
  console.log(`Usage:
  pnpm seed:inventory -- --dir ./seed-clips [--target 30] [--publish-reviewed]

Options:
  --dir <path>          Directory with .mp4/.mov/.m4v/.webm seed clips.
  --target <count>     Minimum live inventory target. Default: ${DEFAULT_TARGET}.
  --publish-reviewed   Approve imported clips after upload. Use only for clips already reviewed by the seed owner.
  --dry-run            Print the import plan without creating uploads.
  --force              Upload all files even when the target is already met.
  --poll-ms <ms>       Upload status polling interval. Default: ${DEFAULT_POLL_MS}.
  --wait-ms <ms>       Per-upload ready timeout. Default: ${DEFAULT_WAIT_MS}.

Environment:
  CIRCLE_API_BASE_URL or VPS_PUBLIC_API_BASE_URL
  CIRCLE_ADMIN_SECRET or ADMIN_SESSION_SECRET
  CIRCLE_ADMIN_ACTOR optional
`);
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseSeedInventoryArgs(argv);

  if (args.help) {
    printHelp();
    return;
  }

  const config = resolveSeedInventoryConfig({
    args,
    envFile: await loadLocalVpsEnv(),
  });

  await runSeedInventory(config);
}

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
