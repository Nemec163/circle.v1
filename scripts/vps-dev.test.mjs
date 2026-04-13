import { describe, expect, it } from 'vitest';

import { buildVpsSmokeTargets, resolveVpsPorts } from './vps-dev.mjs';

describe('vps dev helpers', () => {
  it('falls back to the default published ports', () => {
    expect(resolveVpsPorts({})).toEqual({
      adminPort: 3000,
      apiPort: 3001,
    });
  });

  it('uses explicit published ports when configured', () => {
    expect(
      resolveVpsPorts({
        VPS_ADMIN_PORT: '4300',
        VPS_API_PORT: '4301',
      }),
    ).toEqual({
      adminPort: 4300,
      apiPort: 4301,
    });
  });

  it('builds the expected localhost smoke targets', () => {
    expect(
      buildVpsSmokeTargets({
        VPS_ADMIN_PORT: '3300',
        VPS_API_PORT: '3301',
      }),
    ).toEqual([
      {
        label: 'API health',
        method: 'GET',
        url: 'http://127.0.0.1:3301/health',
      },
      {
        label: 'API readiness',
        method: 'GET',
        url: 'http://127.0.0.1:3301/ready',
      },
      {
        label: 'Runtime config',
        method: 'GET',
        url: 'http://127.0.0.1:3301/v1/config',
      },
      {
        label: 'Admin sign-in',
        method: 'GET',
        url: 'http://127.0.0.1:3300/sign-in',
      },
    ]);
  });
});
