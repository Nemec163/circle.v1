import { describe, expect, it } from 'vitest';

import {
  linkRecordingDraftToUpload,
  parseRecordingDraft,
  serializeRecordingDraft,
} from './recording-draft';

describe('recording draft helpers', () => {
  it('round-trips a valid draft payload', () => {
    const draft = {
      uri: 'file:///cache/circle-draft.mov',
      linkedUploadId: null,
    };

    expect(parseRecordingDraft(serializeRecordingDraft(draft))).toEqual(draft);
  });

  it('links a saved draft to the upload slot that should consume it', () => {
    expect(
      linkRecordingDraftToUpload(
        {
          uri: 'file:///cache/circle-draft.mov',
          linkedUploadId: null,
        },
        'upload-123',
      ),
    ).toEqual({
      uri: 'file:///cache/circle-draft.mov',
      linkedUploadId: 'upload-123',
    });
  });

  it('drops invalid draft payloads instead of crashing hydration', () => {
    expect(parseRecordingDraft(null)).toBeNull();
    expect(parseRecordingDraft('not-json')).toBeNull();
    expect(parseRecordingDraft('{"uri":123}')).toBeNull();
  });
});
