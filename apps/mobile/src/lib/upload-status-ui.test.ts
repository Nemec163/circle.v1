import { describe, expect, it } from 'vitest';

import {
  getUploadModerationLabel,
  getUploadStatusCopy,
  getUploadStatusLabel,
  getUploadStatusTitle,
} from './upload-status-ui';

describe('upload status UI helpers', () => {
  it('prefers moderation-specific labels when a ready upload is published', () => {
    expect(getUploadStatusTitle('ready', 'published')).toBe(
      'Your circle is published',
    );
    expect(getUploadStatusLabel('ready', 'published')).toBe('Published');
    expect(getUploadStatusCopy('ready', null, 'published')).toContain(
      'published',
    );
  });

  it('keeps under-review copy explicit for ready uploads without moderation action', () => {
    expect(getUploadModerationLabel('under_review')).toBe('Under review');
    expect(getUploadStatusLabel('ready', 'under_review')).toBe('Under review');
    expect(getUploadStatusCopy('ready', null, 'under_review')).toContain(
      'waits for review',
    );
  });

  it('keeps non-ready lifecycle labels unchanged', () => {
    expect(getUploadStatusTitle('processing', 'published')).toBe(
      'Processing your circle…',
    );
    expect(getUploadStatusLabel('waiting_for_upload', 'rejected')).toBe(
      'Waiting for upload',
    );
  });
});
