import { describe, expect, it } from 'vitest';

import { getUploadJourneyState } from './upload-journey-state';

describe('getUploadJourneyState', () => {
  it('shows a send-ready draft as the first active step', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Your saved draft is ready to send.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'waiting_for_upload',
      }),
    ).toEqual(
      expect.objectContaining({
        progress: 0.08,
        steps: expect.arrayContaining([
          expect.objectContaining({
            detail: 'Ready',
            label: 'Ready to upload',
            state: 'current',
          }),
        ]),
      }),
    );
  });

  it('maps active transport progress into the radial upload step', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Sending the draft.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: true,
        progressPercent: 42,
        status: 'waiting_for_upload',
      }),
    ).toEqual(
      expect.objectContaining({
        progress: 0.105,
        steps: expect.arrayContaining([
          expect.objectContaining({
            detail: '42%',
            label: 'Uploading',
            state: 'current',
          }),
        ]),
      }),
    );
  });

  it('advances to processing once transport has finished', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Preparing your circle.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'processing',
      }),
    ).toEqual(
      expect.objectContaining({
        steps: expect.arrayContaining([
          expect.objectContaining({
            detail: 'Done',
            label: 'Uploading',
            state: 'complete',
          }),
          expect.objectContaining({
            detail: 'Now',
            label: 'Processing',
            state: 'current',
          }),
        ]),
      }),
    );
  });

  it('keeps review distinct from published outcomes', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Waiting for review.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        moderationStatus: 'under_review',
        progressPercent: 0,
        status: 'ready',
      }),
    ).toEqual(
      expect.objectContaining({
        steps: expect.arrayContaining([
          expect.objectContaining({ state: 'complete' }),
          expect.objectContaining({ state: 'complete' }),
          expect.objectContaining({
            detail: 'Now',
            label: 'Under review',
            state: 'current',
          }),
        ]),
      }),
    );
  });

  it('marks published uploads as complete with a live outcome label', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Published.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        moderationStatus: 'published',
        progressPercent: 0,
        status: 'ready',
      }),
    ).toMatchObject({
      progress: 1,
      steps: [
        { state: 'complete' },
        { state: 'complete' },
        { state: 'complete' },
        {
          detail: 'Live',
          label: 'Published',
          state: 'current',
        },
      ],
    });
  });

  it('maps rejected uploads to a terminal rejected outcome', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Rejected.',
        failureMessage: 'Manual review rejected this circle.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        moderationStatus: 'rejected',
        progressPercent: 0,
        status: 'ready',
      }),
    ).toMatchObject({
      steps: [
        { state: 'complete' },
        { state: 'complete' },
        { state: 'complete' },
        {
          detail: 'Done',
          label: 'Rejected',
          state: 'current',
          sub: 'Manual review rejected this circle.',
        },
      ],
    });
  });

  it('keeps recovery mode explicit when status could not be loaded', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'We are recovering the latest known status now.',
        isErrorWithoutStatus: true,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
      }),
    ).toEqual(
      expect.objectContaining({
        progress: 0.05,
        steps: expect.arrayContaining([
          expect.objectContaining({
            detail: 'Now',
            label: 'Recovering',
            state: 'current',
            sub: 'We are recovering the latest known status now.',
          }),
        ]),
      }),
    );
  });

  it('keeps a retry state explicit when the upload lifecycle fails', () => {
    expect(
      getUploadJourneyState({
        detailCopy: 'Retry upload.',
        failureMessage: 'The publishing link expired.',
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'failed',
      }),
    ).toEqual(
      expect.objectContaining({
        steps: expect.arrayContaining([
          expect.objectContaining({
            detail: 'Retry',
            label: 'Upload failed',
            state: 'current',
            sub: 'The publishing link expired.',
          }),
        ]),
      }),
    );
  });
});
