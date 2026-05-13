import { describe, expect, it } from 'vitest';

import {
  getUploadModerationLabel,
  getUploadStatusCopy,
  getUploadStatusLabel,
  getUploadStatusTone,
  getUploadStatusTitle,
} from './upload-status-ui';

describe('upload status UI helpers', () => {
  it('prefers moderation-specific labels when a ready upload is published', () => {
    expect(getUploadStatusTitle('ready', 'published')).toBe('Published');
    expect(getUploadStatusLabel('ready', 'published')).toBe('Published');
    expect(getUploadStatusCopy('ready', null, 'published')).toContain('live');
  });

  it('keeps under-review copy explicit for ready uploads without moderation action', () => {
    expect(getUploadModerationLabel('under_review')).toBe('Under review');
    expect(getUploadStatusLabel('ready', 'under_review')).toBe('Under review');
    expect(getUploadStatusCopy('ready', null, 'under_review')).toContain(
      'moderation',
    );
  });

  it('keeps non-ready lifecycle labels unchanged', () => {
    expect(getUploadStatusTitle('processing', 'published')).toBe('Publishing');
    expect(getUploadStatusLabel('waiting_for_upload', 'rejected')).toBe(
      'Ready',
    );
  });

  it('exposes a tone for published and rejected states', () => {
    expect(getUploadStatusTone('ready', 'published')).toBe('success');
    expect(getUploadStatusTone('failed', 'under_review')).toBe('danger');
    expect(getUploadStatusTone('processing', 'under_review')).toBe('default');
  });
});
