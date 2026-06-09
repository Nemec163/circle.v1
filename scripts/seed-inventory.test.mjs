import { describe, expect, it } from 'vitest';

import {
  buildDirectUploadHeaders,
  buildReviewedSeedUploadCreateRequest,
  buildSeedInventoryPlan,
  inferVideoContentType,
  isSupportedSeedClipFile,
  parseSeedInventoryArgs,
  resolveSeedInventoryConfig,
} from './seed-inventory.mjs';

describe('seed inventory helpers', () => {
  it('parses the seed directory, target, and publish-reviewed flag', () => {
    expect(
      parseSeedInventoryArgs([
        '--',
        '--dir',
        'seed-clips',
        '--target=50',
        '--publish-reviewed',
      ]),
    ).toMatchObject({
      publishReviewed: true,
      seedDir: 'seed-clips',
      target: 50,
    });
  });

  it('builds a reviewed seed upload request with preflight frames', () => {
    expect(buildReviewedSeedUploadCreateRequest()).toEqual({
      preflight: {
        durationSeconds: 2,
        frames: [
          {
            imageBase64: expect.any(String),
            mimeType: 'image/png',
            requestedTimeSeconds: 0,
          },
        ],
      },
    });
  });

  it('resolves API and admin config from env with process env precedence', () => {
    const config = resolveSeedInventoryConfig({
      args: parseSeedInventoryArgs(['--dir=clips']),
      env: {
        CIRCLE_ADMIN_ACTOR: 'seed-owner@circle.test',
        CIRCLE_ADMIN_SECRET: 'override-secret',
        CIRCLE_API_BASE_URL: 'https://api.example.test/',
      },
      envFile: {
        ADMIN_SESSION_SECRET: 'file-secret',
        VPS_PUBLIC_API_BASE_URL: 'https://file-api.example.test',
      },
      rootDir: '/repo',
    });

    expect(config).toMatchObject({
      adminActor: 'seed-owner@circle.test',
      adminSecret: 'override-secret',
      apiBaseUrl: 'https://api.example.test',
      seedDir: '/repo/clips',
      target: 30,
    });
  });

  it('builds a bounded upload plan unless force is set', () => {
    const files = ['a.mp4', 'b.mp4', 'c.mp4'];

    expect(
      buildSeedInventoryPlan({
        currentInventoryCount: 28,
        files,
        force: false,
        target: 30,
      }),
    ).toMatchObject({
      missingCount: 2,
      selectedFiles: ['a.mp4', 'b.mp4'],
      willUploadCount: 2,
    });

    expect(
      buildSeedInventoryPlan({
        currentInventoryCount: 30,
        files,
        force: true,
        target: 30,
      }),
    ).toMatchObject({
      missingCount: 0,
      selectedFiles: files,
      willUploadCount: 3,
    });
  });

  it('only sends bearer auth to same-origin stub upload targets', () => {
    expect(
      buildDirectUploadHeaders({
        apiBaseUrl: 'https://api.circle.test',
        contentType: 'video/mp4',
        sessionToken: 'session-token',
        uploadUrl: 'https://api.circle.test/v1/uploads/id/stub-upload',
      }),
    ).toEqual({
      Authorization: 'Bearer session-token',
      'Content-Type': 'video/mp4',
    });

    expect(
      buildDirectUploadHeaders({
        apiBaseUrl: 'https://api.circle.test',
        contentType: 'video/mp4',
        sessionToken: 'session-token',
        uploadUrl: 'https://storage.mux.com/direct-upload',
      }),
    ).toEqual({
      'Content-Type': 'video/mp4',
    });
  });

  it('recognizes supported seed video files and content types', () => {
    expect(isSupportedSeedClipFile('clip.MP4')).toBe(true);
    expect(isSupportedSeedClipFile('poster.jpg')).toBe(false);
    expect(inferVideoContentType('clip.mov')).toBe('video/quicktime');
    expect(inferVideoContentType('clip.webm')).toBe('video/webm');
    expect(inferVideoContentType('clip.mp4')).toBe('video/mp4');
  });
});
