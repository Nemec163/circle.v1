import { describe, expect, it } from 'vitest';

import {
  formatProfileHandle,
  formatProfileJoinedLabel,
  getProfileBio,
  getProfileEmptyState,
  getProfileStats,
  getProfileTileTone,
  getProfileUploadsForTab,
  getProfilePrimaryActionLabel,
  getProviderSummary,
} from './profile-presentation';

describe('profile presentation helpers', () => {
  const uploads = [
    {
      uploadId: '1',
      status: 'ready',
      moderationStatus: 'published',
      playbackUrl: 'https://example.com/1.m3u8',
      posterUrl: 'https://example.com/1.jpg',
      failureCode: null,
      failureMessage: null,
      updatedAt: '2026-04-24T10:00:00.000Z',
    },
    {
      uploadId: '2',
      status: 'processing',
      moderationStatus: 'under_review',
      playbackUrl: null,
      posterUrl: null,
      failureCode: null,
      failureMessage: null,
      updatedAt: '2026-04-24T09:00:00.000Z',
    },
    {
      uploadId: '3',
      status: 'ready',
      moderationStatus: 'rejected',
      playbackUrl: null,
      posterUrl: null,
      failureCode: null,
      failureMessage: null,
      updatedAt: '2026-04-24T08:00:00.000Z',
    },
  ] as const;

  it('formats handles from display names', () => {
    expect(formatProfileHandle('Circle User')).toBe('@circleuser');
    expect(formatProfileHandle('   ')).toBe('@circle');
  });

  it('formats joined labels with month and year', () => {
    expect(formatProfileJoinedLabel('2026-04-09T00:00:00.000Z')).toBe(
      'joined april 2026',
    );
    expect(formatProfileJoinedLabel('bad-date')).toBe('joined this session');
  });

  it('summarizes upload stats and filters tabs with real lifecycle states', () => {
    expect(getProfileStats([...uploads])).toEqual([
      { label: 'Circles', value: '3' },
      { label: 'Published', value: '1' },
      { label: 'Pending', value: '1' },
    ]);
    expect(getProfileUploadsForTab([...uploads], 'circles')).toHaveLength(3);
    expect(getProfileUploadsForTab([...uploads], 'pending')).toEqual([
      uploads[1],
    ]);
    expect(getProfileUploadsForTab([...uploads], 'published')).toEqual([
      uploads[0],
    ]);
  });

  it('maps tile tones and provider summaries for settings/profile chrome', () => {
    expect(getProfileTileTone(uploads[0])).toBe('default');
    expect(getProfileTileTone(uploads[1])).toBe('muted');
    expect(getProfileTileTone(uploads[2])).toBe('danger');
    expect(getProviderSummary(['google', 'password'])).toBe('Google + Email');
  });

  it('keeps signed-out and signed-in profile copy honest', () => {
    expect(getProfileBio(null)).toContain('Sign in');
    expect(
      getProfileBio({
        id: 'session-id',
        createdAt: '2026-04-24T10:00:00.000Z',
        expiresAt: null,
        user: {
          id: 'user-id',
          displayName: 'Circle User',
          avatarUrl: null,
          authProviders: ['google'],
        },
      }),
    ).toContain('attached to this identity');
    expect(getProfilePrimaryActionLabel(null)).toBe('Sign in');
  });

  it('returns tab-specific empty states without implying hidden social features', () => {
    expect(getProfileEmptyState('circles', null)).toEqual({
      title: 'No circles yet',
      body: 'Record a circle and its status stays visible here, even before it reaches the public feed.',
      cta: 'Claim or recover',
    });
    expect(getProfileEmptyState('pending', null).body).toContain(
      'under-review circles stay visible here',
    );
    expect(getProfileEmptyState('published', null).title).toBe(
      'Nothing published yet',
    );
  });
});
