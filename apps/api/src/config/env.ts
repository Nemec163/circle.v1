import { loadApiEnv, type ApiEnv } from '@circle/config';

export type AppEnv = ApiEnv;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  return loadApiEnv(source);
}
