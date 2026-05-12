import { spawn } from 'node:child_process';
import { access, copyFile, readFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const LOCAL_COMPOSE_FILE = path.join(
  ROOT_DIR,
  'docker-compose.local.yml',
);
const DEFAULT_API_PORT = 3001;
const DEFAULT_WEB_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
  'http://localhost:19006',
  'http://127.0.0.1:19006',
];

export function parseEnvFile(content) {
  const result = {};

  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim();

    if (!line || line.startsWith('#')) {
      continue;
    }

    const equalIndex = line.indexOf('=');

    if (equalIndex <= 0) {
      continue;
    }

    const key = line
      .slice(0, equalIndex)
      .trim()
      .replace(/^export\s+/u, '');
    let value = line.slice(equalIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    result[key] = value;
  }

  return result;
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

export async function loadLocalEnv(rootDir = ROOT_DIR) {
  const env = {};
  const fileNames = ['.env.example', '.env', '.env.local'];

  for (const fileName of fileNames) {
    const filePath = path.join(rootDir, fileName);
    Object.assign(env, parseEnvFile(await readEnvFile(filePath)));
  }

  return {
    ...env,
    ...process.env,
  };
}

export function resolveApiPort(env) {
  const directPort = Number(env.API_PORT);

  if (Number.isFinite(directPort) && directPort > 0) {
    return directPort;
  }

  try {
    const parsed = new URL(env.API_BASE_URL);
    return Number(parsed.port || DEFAULT_API_PORT);
  } catch {
    return DEFAULT_API_PORT;
  }
}

function normalizeUrl(url) {
  return url.replace(/\/+$/u, '');
}

function isPrivateIpv4Address(address) {
  return (
    address.startsWith('10.') ||
    address.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./u.test(address)
  );
}

function scorePrivateIpv4(address) {
  if (address.startsWith('192.168.')) {
    return 3;
  }

  if (/^172\.(1[6-9]|2\d|3[0-1])\./u.test(address)) {
    return 2;
  }

  if (address.startsWith('10.')) {
    return 1;
  }

  return 0;
}

export function pickLanIpv4Address(networkInterfaces = os.networkInterfaces()) {
  const candidates = [];

  for (const addresses of Object.values(networkInterfaces)) {
    for (const addressInfo of addresses ?? []) {
      if (addressInfo.family !== 'IPv4' || addressInfo.internal) {
        continue;
      }

      if (!isPrivateIpv4Address(addressInfo.address)) {
        continue;
      }

      candidates.push(addressInfo.address);
    }
  }

  return (
    candidates.sort((left, right) => {
      return scorePrivateIpv4(right) - scorePrivateIpv4(left);
    })[0] ?? null
  );
}

export function resolvePublicApiBaseUrl(
  target,
  env,
  networkInterfaces = os.networkInterfaces(),
) {
  if (env.DEV_MOBILE_API_BASE_URL) {
    return normalizeUrl(env.DEV_MOBILE_API_BASE_URL);
  }

  if (env.DEV_PUBLIC_API_BASE_URL) {
    return normalizeUrl(env.DEV_PUBLIC_API_BASE_URL);
  }

  const apiPort = resolveApiPort(env);

  if (target === 'android') {
    return `http://10.0.2.2:${apiPort}`;
  }

  if (target === 'device') {
    const lanAddress = pickLanIpv4Address(networkInterfaces);

    if (!lanAddress) {
      throw new Error(
        'Could not detect a LAN IPv4 address. Set DEV_PUBLIC_API_BASE_URL in .env.local and retry.',
      );
    }

    return `http://${lanAddress}:${apiPort}`;
  }

  return `http://localhost:${apiPort}`;
}

export function resolveDeviceLanHost(
  env,
  networkInterfaces = os.networkInterfaces(),
) {
  if (env.DEV_PUBLIC_API_BASE_URL) {
    try {
      return new URL(env.DEV_PUBLIC_API_BASE_URL).hostname;
    } catch {
      // Fall through to LAN autodetection.
    }
  }

  return pickLanIpv4Address(networkInterfaces);
}

export function buildLocalCorsOrigins(env) {
  const configuredOrigins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return [...new Set([...configuredOrigins, ...DEFAULT_WEB_ORIGINS])].join(',');
}

export function createServiceEnv(
  service,
  target,
  env,
  networkInterfaces = os.networkInterfaces(),
) {
  const apiPort = resolveApiPort(env);
  const publicApiBaseUrl = resolvePublicApiBaseUrl(
    target,
    env,
    networkInterfaces,
  );
  const nextEnv = {
    ...process.env,
    ...env,
  };

  if (service === 'api') {
    nextEnv.API_BASE_URL = publicApiBaseUrl;
    nextEnv.CORS_ORIGINS = buildLocalCorsOrigins(env);
  }

  if (service === 'mobile') {
    nextEnv.EXPO_PUBLIC_API_BASE_URL = publicApiBaseUrl;
  }

  if (service === 'admin') {
    nextEnv.PORT = '3000';
    nextEnv.NEXT_PUBLIC_API_BASE_URL = `http://localhost:${apiPort}`;
  }

  return nextEnv;
}

async function isTcpPortAvailable(port, host = '127.0.0.1') {
  return await new Promise((resolve, reject) => {
    const server = createServer();

    const finish = (result) => {
      server.close(() => resolve(result));
    };

    server.once('error', (error) => {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === 'EADDRINUSE') {
          resolve(false);
          return;
        }
      }

      reject(error);
    });

    server.once('listening', () => finish(true));
    server.listen(port, host);
  });
}

async function assertRequiredPortsAvailable(env) {
  const ports = [...new Set([3000, resolveApiPort(env)])];

  for (const port of ports) {
    const available = await isTcpPortAvailable(port);

    if (!available) {
      throw new Error(
        `Port ${String(port)} is already in use. Stop the existing service on that port before running the local stack.`,
      );
    }
  }
}

async function ensureLocalEnvFile(rootDir = ROOT_DIR) {
  const envPath = path.join(rootDir, '.env');
  const envLocalPath = path.join(rootDir, '.env.local');

  if ((await pathExists(envPath)) || (await pathExists(envLocalPath))) {
    return {
      created: false,
      path: (await pathExists(envLocalPath)) ? envLocalPath : envPath,
    };
  }

  await copyFile(path.join(rootDir, '.env.example'), envLocalPath);

  return {
    created: true,
    path: envLocalPath,
  };
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForTcpPort(host, port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const connected = await new Promise((resolve) => {
      const socket = createConnection({ host, port });
      let settled = false;

      const finish = (result) => {
        if (settled) {
          return;
        }

        settled = true;
        socket.destroy();
        resolve(result);
      };

      socket.setTimeout(1_000);
      socket.once('connect', () => finish(true));
      socket.once('timeout', () => finish(false));
      socket.once('error', () => finish(false));
    });

    if (connected) {
      return;
    }

    await delay(500);
  }

  throw new Error(`Timed out waiting for ${host}:${port}`);
}

async function waitForHttpOk(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);

      if (response.ok) {
        return;
      }
    } catch {
      // Keep polling until the service boots or timeout expires.
    }

    await delay(500);
  }

  throw new Error(`Timed out waiting for ${url}`);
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
    'Docker Compose is required. Install Docker Desktop (or compatible compose support) and retry.',
  );
}

async function runComposeCommand(composeArgs) {
  const compose = await detectComposeCommand();
  await runCommand(compose.command, [...compose.args, ...composeArgs]);
}

async function bringInfraUp() {
  await runComposeCommand(['-f', LOCAL_COMPOSE_FILE, 'up', '-d']);
  await Promise.all([
    waitForTcpPort('127.0.0.1', 5432),
    waitForTcpPort('127.0.0.1', 6379),
  ]);
}

async function bringInfraDown() {
  await runComposeCommand(['-f', LOCAL_COMPOSE_FILE, 'down']);
}

function prefixStream(stream, prefix, targetStream) {
  if (!stream) {
    return;
  }

  let buffered = '';

  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffered += chunk;
    const lines = buffered.split(/\r?\n/u);
    buffered = lines.pop() ?? '';

    for (const line of lines) {
      targetStream.write(`${prefix}${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffered) {
      targetStream.write(`${prefix}${buffered}\n`);
    }
  });
}

function createBackgroundService(service, target, env) {
  const command = resolveServiceCommand(service, target);
  const child = spawnCommand(command.command, command.args, {
    env: createServiceEnv(service, target, env),
    stdio: ['inherit', 'pipe', 'pipe'],
  });

  prefixStream(child.stdout, `[${service}] `, process.stdout);
  prefixStream(child.stderr, `[${service}] `, process.stderr);

  return child;
}

function stopChildProcess(child) {
  if (child.killed || child.exitCode !== null) {
    return;
  }

  child.kill('SIGINT');
  setTimeout(() => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
    }
  }, 2_000).unref?.();
}

export function resolveServiceCommand(service, target) {
  if (service === 'api') {
    return {
      command: 'pnpm',
      args: ['--filter', '@circle/api', 'start'],
    };
  }

  if (service === 'worker') {
    return {
      command: 'pnpm',
      args: ['--filter', '@circle/worker', 'start'],
    };
  }

  if (service === 'admin') {
    return {
      command: 'pnpm',
      args: ['--filter', '@circle/admin', 'dev'],
    };
  }

  if (service === 'mobile') {
    if (target === 'device') {
      return {
        command: 'pnpm',
        args: [
          '--filter',
          '@circle/mobile',
          'exec',
          'expo',
          'start',
          '--dev-client',
          '--host',
          'lan',
        ],
      };
    }

    const mobileScript = {
      android: 'android',
      ios: 'ios',
      web: 'web',
    }[target];

    if (!mobileScript) {
      throw new Error(`Unsupported mobile target: ${target}`);
    }

    return {
      command: 'pnpm',
      args: ['--filter', '@circle/mobile', mobileScript],
    };
  }

  throw new Error(`Unsupported service: ${service}`);
}

async function runSingleService(service, target = 'web') {
  await ensureLocalEnvFile();
  const env = await loadLocalEnv();
  const command = resolveServiceCommand(service, target);

  await runCommand(command.command, command.args, {
    env: createServiceEnv(service, target, env),
  });
}

async function runMigrations() {
  await ensureLocalEnvFile();
  const env = await loadLocalEnv();

  await runCommand('pnpm', ['--filter', '@circle/api', 'migrate'], {
    env: createServiceEnv('api', 'web', env),
  });
}

async function runStack(target = 'web') {
  const envFile = await ensureLocalEnvFile();

  if (envFile.created) {
    console.log(
      `Created ${path.relative(ROOT_DIR, envFile.path)} from .env.example.`,
    );
  }

  const env = await loadLocalEnv();
  await assertRequiredPortsAvailable(env);
  await bringInfraUp();
  await runCommand('pnpm', ['--filter', '@circle/api', 'migrate'], {
    env: createServiceEnv('api', target, env),
  });

  const api = createBackgroundService('api', target, env);
  const worker = createBackgroundService('worker', target, env);
  const admin = createBackgroundService('admin', target, env);
  const backgroundChildren = [api, worker, admin];
  let shuttingDown = false;

  const shutdown = () => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    for (const child of backgroundChildren) {
      stopChildProcess(child);
    }
  };

  for (const child of backgroundChildren) {
    child.once('exit', (code) => {
      if (!shuttingDown && code !== 0) {
        console.error(
          `A background service exited early with code ${String(code)}.`,
        );
        shutdown();
      }
    });
  }

  process.once('SIGINT', () => {
    shutdown();
  });
  process.once('SIGTERM', () => {
    shutdown();
  });

  await waitForHttpOk(`http://localhost:${resolveApiPort(env)}/health`);

  const publicApiBaseUrl = resolvePublicApiBaseUrl(target, env);
  console.log(`API ready on http://localhost:${resolveApiPort(env)}.`);
  console.log(`Admin ready on http://localhost:3000/sign-in.`);
  console.log(`Mobile target ${target} will use ${publicApiBaseUrl}.`);

  const mobileCommand = resolveServiceCommand('mobile', target);
  const mobile = spawnCommand(mobileCommand.command, mobileCommand.args, {
    env: createServiceEnv('mobile', target, env),
    stdio: 'inherit',
  });
  const mobileResult = await waitForExit(mobile);

  shutdown();
  await Promise.all(backgroundChildren.map((child) => waitForExit(child)));

  if (mobileResult.code !== 0) {
    throw new Error(`mobile exited with code ${String(mobileResult.code)}`);
  }
}

function printUsage() {
  console.log(`Usage:
  node scripts/local-dev.mjs setup
  node scripts/local-dev.mjs infra up
  node scripts/local-dev.mjs infra down
  node scripts/local-dev.mjs migrate
  node scripts/local-dev.mjs run api
  node scripts/local-dev.mjs run worker
  node scripts/local-dev.mjs run admin
  node scripts/local-dev.mjs run mobile <ios|android|web|device>
  node scripts/local-dev.mjs stack <ios|android|web|device>`);
}

async function main(argv) {
  const [command, subcommand, target] = argv;

  if (!command) {
    printUsage();
    return;
  }

  if (command === 'setup') {
    const result = await ensureLocalEnvFile();
    console.log(
      result.created
        ? `Created ${path.relative(ROOT_DIR, result.path)} from .env.example.`
        : `Using ${path.relative(ROOT_DIR, result.path)}.`,
    );
    return;
  }

  if (command === 'infra' && subcommand === 'up') {
    await ensureLocalEnvFile();
    await bringInfraUp();
    console.log('Postgres and Redis are ready.');
    return;
  }

  if (command === 'infra' && subcommand === 'down') {
    await bringInfraDown();
    return;
  }

  if (command === 'migrate') {
    await runMigrations();
    return;
  }

  if (command === 'run') {
    if (!subcommand) {
      throw new Error('run requires a service name.');
    }

    await runSingleService(subcommand, target ?? 'web');
    return;
  }

  if (command === 'stack') {
    await runStack(subcommand ?? 'web');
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
