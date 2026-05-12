import { describe, expect, it } from 'vitest';

import { canRefreshUploadGrant } from './upload-retry';

describe('upload retry helpers', () => {
  it('allows fresh upload links for locally expired grants', () => {
    expect(
      canRefreshUploadGrant({
        failureCode: null,
        hasExpiredUploadTarget: true,
        hasLinkedDraft: true,
      }),
    ).toBe(true);
  });

  it.each(['upload_expired', 'upload_grant_expired'])(
    'allows fresh upload links for %s failures',
    (failureCode) => {
      expect(
        canRefreshUploadGrant({
          failureCode,
          hasExpiredUploadTarget: false,
          hasLinkedDraft: true,
        }),
      ).toBe(true);
    },
  );

  it('does not offer retry without the local recording draft', () => {
    expect(
      canRefreshUploadGrant({
        failureCode: 'upload_expired',
        hasExpiredUploadTarget: true,
        hasLinkedDraft: false,
      }),
    ).toBe(false);
  });
});
