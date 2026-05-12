import { describe, expect, it } from 'vitest';

import {
  buildLocalCorsOrigins,
  createServiceEnv,
  parseEnvFile,
  pickLanIpv4Address,
  resolveDeviceLanHost,
  resolveServiceCommand,
  resolvePublicApiBaseUrl,
} from './local-dev.mjs';

describe('local dev helpers', () => {
  it('parses .env lines while ignoring comments and blank lines', () => {
    expect(
      parseEnvFile(`
        # comment
        API_PORT=3001
        export DEV_PUBLIC_API_BASE_URL="http://192.168.0.8:3001"

      `),
    ).toEqual({
      API_PORT: '3001',
      DEV_PUBLIC_API_BASE_URL: 'http://192.168.0.8:3001',
    });
  });

  it('uses emulator/device aware API base URLs', () => {
    expect(resolvePublicApiBaseUrl('ios', { API_PORT: '3001' })).toBe(
      'http://localhost:3001',
    );
    expect(resolvePublicApiBaseUrl('android', { API_PORT: '3001' })).toBe(
      'http://10.0.2.2:3001',
    );
    expect(
      resolvePublicApiBaseUrl(
        'device',
        { API_PORT: '3001' },
        {
          en0: [
            {
              address: '192.168.1.22',
              family: 'IPv4',
              internal: false,
            },
          ],
        },
      ),
    ).toBe('http://192.168.1.22:3001');
  });

  it('prefers an explicit public API override for device launches', () => {
    expect(
      resolvePublicApiBaseUrl('device', {
        API_PORT: '3001',
        DEV_PUBLIC_API_BASE_URL: 'http://10.1.2.3:3001/',
      }),
    ).toBe('http://10.1.2.3:3001');
  });

  it('lets mobile use a remote API without changing the Metro device host override', () => {
    expect(
      resolvePublicApiBaseUrl('device', {
        API_PORT: '3001',
        DEV_PUBLIC_API_BASE_URL: 'http://192.168.1.20:3001',
        DEV_MOBILE_API_BASE_URL: 'https://dev.circle.example/',
      }),
    ).toBe('https://dev.circle.example');

    expect(
      resolveDeviceLanHost(
        {
          DEV_PUBLIC_API_BASE_URL: 'http://192.168.1.20:3001',
          DEV_MOBILE_API_BASE_URL: 'https://dev.circle.example/',
        },
        {},
      ),
    ).toBe('192.168.1.20');
  });

  it('chooses a private LAN IPv4 address when multiple interfaces exist', () => {
    expect(
      pickLanIpv4Address({
        en0: [
          {
            address: '100.64.0.3',
            family: 'IPv4',
            internal: false,
          },
          {
            address: '192.168.1.12',
            family: 'IPv4',
            internal: false,
          },
        ],
        lo0: [
          {
            address: '127.0.0.1',
            family: 'IPv4',
            internal: true,
          },
        ],
      }),
    ).toBe('192.168.1.12');
  });

  it('derives the device Metro host from an explicit public API override', () => {
    expect(
      resolveDeviceLanHost({
        DEV_PUBLIC_API_BASE_URL: 'http://192.168.1.20:3001',
      }),
    ).toBe('192.168.1.20');
  });

  it('falls back to private LAN IPv4 autodetection for device Metro host', () => {
    expect(
      resolveDeviceLanHost(
        {},
        {
          bridge0: [
            {
              address: '100.64.0.3',
              family: 'IPv4',
              internal: false,
            },
          ],
          en0: [
            {
              address: '192.168.1.15',
              family: 'IPv4',
              internal: false,
            },
          ],
        },
      ),
    ).toBe('192.168.1.15');
  });

  it('augments API CORS origins with local web defaults', () => {
    expect(
      buildLocalCorsOrigins({ CORS_ORIGINS: 'http://localhost:3000' }),
    ).toBe(
      [
        'http://localhost:3000',
        'http://localhost:8081',
        'http://127.0.0.1:8081',
        'http://localhost:19006',
        'http://127.0.0.1:19006',
      ].join(','),
    );
  });

  it('keeps admin on localhost while mobile/api use target-specific hosts', () => {
    const env = {
      API_PORT: '3001',
      CORS_ORIGINS: 'http://localhost:3000',
    };

    expect(createServiceEnv('api', 'android', env).API_BASE_URL).toBe(
      'http://10.0.2.2:3001',
    );
    expect(
      createServiceEnv('mobile', 'android', env).EXPO_PUBLIC_API_BASE_URL,
    ).toBe('http://10.0.2.2:3001');
    expect(
      createServiceEnv('admin', 'android', env).NEXT_PUBLIC_API_BASE_URL,
    ).toBe('http://localhost:3001');
    expect(createServiceEnv('admin', 'android', env).PORT).toBe('3000');
  });

  it('starts physical-device Expo sessions in dev-client LAN mode', () => {
    expect(resolveServiceCommand('mobile', 'device')).toEqual({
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
    });
  });
});
