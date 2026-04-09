import { buildApp } from './app.js';

async function start() {
  const app = await buildApp();

  await app.listen({
    host: app.env.API_HOST,
    port: app.env.API_PORT,
  });
}

start().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
