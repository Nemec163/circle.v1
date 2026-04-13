import { spawn } from 'node:child_process';
import { access, copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { ROOT_DIR, parseEnvFile } from './local-dev.mjs';

export const VPS_COMPOSE_FILE = path.join(
  ROOT_DIR,
  'docker-compose.vps-dev.yml',
);
export const VPS_ENV_TEMPLATE_FILE = path.join(
  ROOT_DIR,
  '.env.vps.dev.example',
);
export const VPS_ENV_FILE = path.join(ROOT_DIR, '.env.vps.dev');
const VPS_ENV_FILE_NAME = path.basename(VPS_ENV_FILE);
const VPS_ENV_TEMPLATE_FILE_NAME = path.basename(VPS_ENV_TEMPLATE_FILE);

const DEFAULT_API_PORT = 3001;
const DEFAULT_ADMIN_PORT = 3000;

function resolveVpsPath(rootDir, fileName) {
  return path.join(rootDir, fileName);
}

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readEnvFile(targetPath) {
  try {
    return await readFile(targetPath, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'ENOENT') {
        return '';
      }
    }

    throw error;
  }
}

export async function loadVpsEnv(rootDir = ROOT_DIR) {
  return {
    ...parseEnvFile(
      await readEnvFile(resolveVpsPath(rootDir, VPS_ENV_FILE_NAME)),
    ),
    ...process.env,
  };
}

export function resolveVpsPorts(env) {
  const apiPort = Number(env.VPS_API_PORT);
  const adminPort = Number(env.VPS_ADMIN_PORT);

  return {
    apiPort:
      Number.isFinite(apiPort) && apiPort > 0 ? apiPort : DEFAULT_API_PORT,
    adminPort:
      Number.isFinite(adminPort) && adminPort > 0
        ? adminPort
        : DEFAULT_ADMIN_PORT,
  };
}

export function buildVpsSmokeTargets(env) {
  const { apiPort, adminPort } = resolveVpsPorts(env);

  return [
    {
      label: 'API health',
      method: 'GET',
      url: `http://127.0.0.1:${apiPort}/health`,
    },
    {
      label: 'Runtime config',
      method: 'GET',
      url: `http://127.0.0.1:${apiPort}/v1/config`,
    },
    {
      label: 'Admin sign-in',
      method: 'GET',
      url: `http://127.0.0.1:${adminPort}/sign-in`,
    },
  ];
}

async function ensureVpsEnvFile(rootDir = ROOT_DIR) {
  const envFilePath = resolveVpsPath(rootDir, VPS_ENV_FILE_NAME);

  if (await pathExists(envFilePath)) {
    return {
      created: false,
      path: envFilePath,
    };
  }

  await copyFile(
    resolveVpsPath(rootDir, VPS_ENV_TEMPLATE_FILE_NAME),
    envFilePath,
  );

  return {
    created: true,
    path: envFilePath,
  };
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForHttpOk(url, options = {}) {
  const { method = 'GET', timeoutMs = 60_000 } = options;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        method,
      });

      if (response.ok) {
        return;
      }
    } catch {
      // Poll until the service responds or the timeout expires.
    }

    await delay(1_000);
  }

  throw new Error(`Timed out waiting for ${method} ${url}`);
}

function spawnCommand(command, args, options = {}) {
  return spawn(command, args, {
    cwd: ROOT_DIR,
    env: options.env ?? process.env,
    stdio: options.stdio ?? 'inherit',
  });
}

function waitForExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({
      code: child.exitCode ?? (child.signalCode ? 1 : 0),
      signal: child.signalCode,
    });
  }

  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      resolve({
        code: code ?? (signal ? 1 : 0),
        signal,
      });
    });
  });
}

async function runCommand(command, args, options = {}) {
  const child = spawnCommand(command, args, options);
  const result = await waitForExit(child);

  if (result.code !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} exited with code ${String(result.code)}`,
    );
  }
}

async function runCommandCapture(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: ROOT_DIR,
    env: options.env ?? process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';

  child.stdout?.on('data', (chunk) => {
    stdout += String(chunk);
  });
  child.stderr?.on('data', (chunk) => {
    stderr += String(chunk);
  });

  const result = await waitForExit(child);

  if (result.code !== 0) {
    throw new Error(
      stderr.trim() ||
        `${command} ${args.join(' ')} exited with code ${String(result.code)}`,
    );
  }

  return {
    stderr,
    stdout,
  };
}

async function detectComposeCommand() {
  const candidates = [
    { command: 'docker', args: ['compose'] },
    { command: 'docker-compose', args: [] },
  ];

  for (const candidate of candidates) {
    try {
      await runCommand(candidate.command, [...candidate.args, 'version'], {
        stdio: 'ignore',
      });
      return candidate;
    } catch {
      // Try the next compose surface.
    }
  }

  throw new Error(
    'Docker Compose is required. Install Docker Engine/Desktop with compose support and retry.',
  );
}

async function runComposeCommand(composeArgs, options = {}) {
  const compose = await detectComposeCommand();
  const baseArgs = ['-f', VPS_COMPOSE_FILE, '--env-file', VPS_ENV_FILE];

  await runCommand(
    compose.command,
    [...compose.args, ...baseArgs, ...composeArgs],
    {
      stdio: options.stdio ?? 'inherit',
    },
  );
}

async function waitForServiceHealthy(service, timeoutMs = 60_000) {
  const compose = await detectComposeCommand();
  const baseArgs = ['-f', VPS_COMPOSE_FILE, '--env-file', VPS_ENV_FILE];
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const ps = await runCommandCapture(compose.command, [
      ...compose.args,
      ...baseArgs,
      'ps',
      '-q',
      service,
    ]);
    const containerId = ps.stdout.trim();

    if (containerId) {
      const inspect = await runCommandCapture('docker', [
        'inspect',
        '--format',
        '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}',
        containerId,
      ]);

      if (inspect.stdout.trim() === 'healthy') {
        return;
      }
    }

    await delay(1_000);
  }

  throw new Error(`Timed out waiting for ${service} to become healthy`);
}

async function buildImages() {
  await runComposeCommand(['build', 'api', 'worker', 'admin']);
}

async function startStatefulServices() {
  await runComposeCommand(['up', '-d', 'postgres', 'redis']);
  await waitForServiceHealthy('postgres');
  await waitForServiceHealthy('redis');
}

async function runMigrations() {
  await runComposeCommand([
    'run',
    '--rm',
    '--no-deps',
    'api',
    'pnpm',
    '--filter',
    '@circle/api',
    'migrate',
  ]);
}

async function startAppServices() {
  await runComposeCommand([
    'up',
    '-d',
    '--force-recreate',
    'api',
    'worker',
    'admin',
  ]);
}

async function runSmokeChecks() {
  const env = await loadVpsEnv();
  const targets = buildVpsSmokeTargets(env);

  for (const target of targets) {
    await waitForHttpOk(target.url, {
      method: target.method,
    });
    console.log(`Smoke passed: ${target.label} (${target.url})`);
  }
}

async function printComposePs() {
  await runComposeCommand(['ps']);
}

function printUsage() {
  console.log(`Usage:
  node scripts/vps-dev.mjs setup
  node scripts/vps-dev.mjs up
  node scripts/vps-dev.mjs down
  node scripts/vps-dev.mjs migrate
  node scripts/vps-dev.mjs smoke
  node scripts/vps-dev.mjs ps
  node scripts/vps-dev.mjs logs [service]`);
}

async function main(argv) {
  const [command, service] = argv;

  if (!command) {
    printUsage();
    return;
  }

  if (command === 'setup') {
    const result = await ensureVpsEnvFile();
    console.log(
      result.created
        ? `Created ${path.relative(ROOT_DIR, result.path)} from .env.vps.dev.example.`
        : `Using ${path.relative(ROOT_DIR, result.path)}.`,
    );
    return;
  }

  await ensureVpsEnvFile();

  if (command === 'up') {
    await buildImages();
    await startStatefulServices();
    await runMigrations();
    await startAppServices();
    await runSmokeChecks();
    await printComposePs();
    return;
  }

  if (command === 'down') {
    await runComposeCommand(['down']);
    return;
  }

  if (command === 'migrate') {
    await startStatefulServices();
    await runMigrations();
    return;
  }

  if (command === 'smoke') {
    await runSmokeChecks();
    return;
  }

  if (command === 'ps') {
    await printComposePs();
    return;
  }

  if (command === 'logs') {
    await runComposeCommand(service ? ['logs', '-f', service] : ['logs', '-f']);
    return;
  }

  printUsage();
  process.exitCode = 1;
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
