import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import {
  captureServerException,
  flushSentry,
  initializeSentry,
} from './lib/sentry.js';

async function start() {
  const env = loadEnv();
  initializeSentry(env);
  const app = await buildApp({ env });

  await app.listen({
    host: app.env.API_HOST,
    port: app.env.API_PORT,
  });
}

start().catch((error: unknown) => {
  captureServerException(error, { stage: 'server-start' });
  console.error(error);
  void flushSentry();
  process.exitCode = 1;
});
