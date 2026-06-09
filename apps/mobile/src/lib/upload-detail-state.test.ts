import { describe, expect, it } from 'vitest';

import {
  getUploadDetailState,
  shouldShowUploadDraftPreview,
} from './upload-detail-state';

describe('getUploadDetailState', () => {
  it('turns a waiting upload with a linked draft into a sendable local state', () => {
    expect(
      getUploadDetailState({
        hasLinkedDraft: true,
        hasUploadTarget: true,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'waiting_for_upload',
      }),
    ).toMatchObject({
      label: 'Ready',
      localDraftCopy: null,
      showLocalDraftCard: false,
      showUploadButton: true,
      title: 'Ready to publish',
    });
  });

  it('keeps the missing-draft recovery copy explicit for a waiting upload', () => {
    expect(
      getUploadDetailState({
        hasLinkedDraft: false,
        hasUploadTarget: false,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'waiting_for_upload',
      }),
    ).toMatchObject({
      localDraftCopy: 'Record again to publish.',
      showLocalDraftCard: true,
      showUploadButton: false,
    });
  });

  it('exposes retry guidance for failed uploads', () => {
    expect(
      getUploadDetailState({
        failureMessage: 'The upload target rejected the draft (500).',
        hasLinkedDraft: false,
        hasUploadTarget: false,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'failed',
      }),
    ).toMatchObject({
      copy: 'The upload target rejected the draft (500).',
      label: 'Failed',
      showRecordNewDraftLink: true,
      showUploadButton: false,
      title: 'Upload failed',
    });
  });

  it('keeps moderation-aware ready states distinct', () => {
    expect(
      getUploadDetailState({
        hasLinkedDraft: false,
        hasUploadTarget: false,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        moderationStatus: 'published',
        progressPercent: 0,
        status: 'ready',
      }),
    ).toMatchObject({
      label: 'Published',
      showRecordNewDraftLink: false,
      title: 'Published',
    });

    expect(
      getUploadDetailState({
        hasLinkedDraft: false,
        hasUploadTarget: false,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        moderationStatus: 'rejected',
        progressPercent: 0,
        status: 'ready',
      }),
    ).toMatchObject({
      label: 'Rejected',
      title: 'Not published',
    });
  });

  it('lets active upload transport override the server status copy', () => {
    expect(
      getUploadDetailState({
        hasLinkedDraft: true,
        hasUploadTarget: true,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: true,
        progressPercent: 42,
        status: 'waiting_for_upload',
      }),
    ).toMatchObject({
      copy: expect.stringContaining('42% uploaded'),
      label: '42%',
      showLocalDraftCard: false,
      showProgressBar: true,
      showUploadButton: true,
      title: 'Publishing',
    });
  });

  it('falls back cleanly when status recovery has no data yet', () => {
    expect(
      getUploadDetailState({
        hasLinkedDraft: false,
        hasUploadTarget: false,
        isErrorWithoutStatus: true,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
      }),
    ).toMatchObject({
      label: 'Unavailable',
      showLocalDraftCard: false,
      showUploadButton: false,
      title: 'Preparing',
    });
  });

  it('does not expose send-now when the upload slot lost its direct target', () => {
    expect(
      getUploadDetailState({
        hasLinkedDraft: true,
        hasUploadTarget: false,
        isErrorWithoutStatus: false,
        isLoadingWithoutStatus: false,
        isUploading: false,
        progressPercent: 0,
        status: 'waiting_for_upload',
      }),
    ).toMatchObject({
      localDraftCopy: 'Create a fresh link to publish this saved circle.',
      showUploadButton: false,
    });
  });
});

describe('shouldShowUploadDraftPreview', () => {
  it('shows a linked local draft before direct upload finishes', () => {
    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: true,
        isUploading: false,
        status: 'waiting_for_upload',
      }),
    ).toBe(true);

    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: true,
        isUploading: true,
        status: 'processing',
      }),
    ).toBe(true);
  });

  it('keeps the preview available while status is still recovering or failed', () => {
    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: true,
        isUploading: false,
      }),
    ).toBe(true);

    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: true,
        isUploading: false,
        status: 'failed',
      }),
    ).toBe(true);
  });

  it('hides the local preview once the upload has moved past local transport', () => {
    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: true,
        isUploading: false,
        status: 'processing',
      }),
    ).toBe(false);

    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: true,
        isUploading: false,
        status: 'ready',
      }),
    ).toBe(false);
  });

  it('never shows a preview without a linked local draft', () => {
    expect(
      shouldShowUploadDraftPreview({
        hasLinkedDraft: false,
        isUploading: true,
        status: 'waiting_for_upload',
      }),
    ).toBe(false);
  });
});
