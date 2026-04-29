import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_BASE_APP_ID = 'com.nmc.circle';
const DEFAULT_E2E_PASSWORD = 'circle-e2e-password-2026';
const DEFAULT_OUTPUT_DIR = 'test-results/maestro';

function parseArgs(argv) {
  const args = [...argv];
  const command = args.shift() ?? 'test';
  let platform = process.env.MAESTRO_PLATFORM ?? 'ios';
  const passthrough = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--platform') {
      platform = args[index + 1] ?? platform;
      index += 1;
      continue;
    }

    if (arg.startsWith('--platform=')) {
      platform = arg.slice('--platform='.length);
      continue;
    }

    passthrough.push(arg);
  }

  return {
    command,
    passthrough,
    platform: normalizePlatform(platform),
  };
}

function normalizePlatform(value) {
  const normalized = value.toLowerCase();

  if (normalized === 'ios' || normalized === 'android') {
    return normalized;
  }

  throw new Error(`Unsupported Maestro platform: ${value}`);
}

function resolveVariant() {
  const variant = process.env.APP_VARIANT?.trim();

  if (variant === 'qa' || variant === 'production') {
    return variant;
  }

  return 'development';
}

function resolveAppId() {
  if (process.env.MAESTRO_APP_ID?.trim()) {
    return process.env.MAESTRO_APP_ID.trim();
  }

  const baseAppId =
    process.env.MAESTRO_BASE_APP_ID?.trim() || DEFAULT_BASE_APP_ID;

  switch (resolveVariant()) {
    case 'qa':
      return `${baseAppId}.qa`;
    case 'production':
      return baseAppId;
    default:
      return `${baseAppId}.dev`;
  }
}

function createMaestroEnv(appId, platform) {
  const maestroBin = path.join(os.homedir(), '.maestro', 'bin');
  const pathValue = process.env.PATH?.includes(maestroBin)
    ? process.env.PATH
    : `${process.env.PATH ?? ''}${path.delimiter}${maestroBin}`;
  const runId =
    process.env.MAESTRO_E2E_RUN_ID?.trim() ||
    new Date().toISOString().replaceAll(/\D/g, '').slice(0, 14);

  return {
    ...process.env,
    APP_ID: appId,
    E2E_DISPLAY_NAME: process.env.E2E_DISPLAY_NAME ?? 'Circle Smoke',
    E2E_FEED_EMAIL:
      process.env.E2E_FEED_EMAIL ?? `circle.e2e.feed.${runId}@example.com`,
    E2E_PASSWORD: process.env.E2E_PASSWORD ?? DEFAULT_E2E_PASSWORD,
    E2E_PROFILE_EMAIL:
      process.env.E2E_PROFILE_EMAIL ??
      `circle.e2e.profile.${runId}@example.com`,
    E2E_RECORD_EMAIL:
      process.env.E2E_RECORD_EMAIL ?? `circle.e2e.record.${runId}@example.com`,
    MAESTRO_APP_ID: appId,
    MAESTRO_PLATFORM: platform,
    MAESTRO_TEST_OUTPUT_DIR:
      process.env.MAESTRO_TEST_OUTPUT_DIR ?? DEFAULT_OUTPUT_DIR,
    PATH: pathValue,
  };
}

function printInstallHelp() {
  console.error(`Maestro CLI was not found.

Install it on macOS with:
  curl -fsSL "https://get.maestro.mobile.dev" | bash

Then either open a new terminal or run:
  export PATH="$PATH":"$HOME/.maestro/bin"`);
}

function createMaestroVariableArgs(env, names) {
  return names.flatMap((name) => ['-e', `${name}=${env[name] ?? ''}`]);
}

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      env,
      stdio: 'inherit',
    });

    child.once('error', reject);
    child.once('exit', (code, signal) => {
      resolve({
        code: code ?? (signal ? 1 : 0),
        signal,
      });
    });
  });
}

async function main(argv) {
  const { command, passthrough, platform } = parseArgs(argv);
  const appId = resolveAppId();
  const env = createMaestroEnv(appId, platform);
  const maestroVariableArgs = createMaestroVariableArgs(env, [
    'APP_ID',
    'E2E_DISPLAY_NAME',
    'E2E_FEED_EMAIL',
    'E2E_PASSWORD',
    'E2E_PROFILE_EMAIL',
    'E2E_RECORD_EMAIL',
  ]);
  const hasOutputDir = passthrough.some(
    (arg) =>
      arg === '--test-output-dir' || arg.startsWith('--test-output-dir='),
  );
  const args =
    command === 'test'
      ? [
          'test',
          ...maestroVariableArgs,
          '-p',
          platform,
          ...(hasOutputDir
            ? []
            : ['--test-output-dir', env.MAESTRO_TEST_OUTPUT_DIR]),
          ...passthrough,
        ]
      : [command, ...passthrough];

  console.log(`Maestro app id: ${appId}`);
  console.log(`Maestro platform: ${platform}`);

  try {
    const result = await run('maestro', args, env);

    if (result.code !== 0) {
      process.exitCode = result.code;
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'ENOENT') {
        printInstallHelp();
        process.exitCode = 127;
        return;
      }
    }

    throw error;
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
