import { describe, expect, it } from 'vitest';

import { getUploadDetailState } from './upload-detail-state';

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
      label: 'Waiting for upload',
      localDraftCopy:
        'This saved draft is linked to the current upload slot and can be sent now.',
      showLocalDraftCard: true,
      showUploadButton: true,
      title: 'Upload is ready to start',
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
      localDraftCopy:
        'This upload slot is still waiting for a linked local draft. Return to record, save a clip, then create a fresh upload slot.',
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
      title: 'Upload needs attention',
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
      title: 'Your circle is published',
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
      title: 'Your circle was rejected',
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
      copy: expect.stringContaining('42% complete'),
      label: 'Uploading 42%',
      showLocalDraftCard: true,
      showProgressBar: true,
      showUploadButton: true,
      title: 'Uploading your circle…',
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
      title: 'Preparing your circle...',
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
      localDraftCopy:
        'This saved draft is linked, but the current upload slot no longer has a direct upload target. Create a fresh upload slot before sending bytes.',
      showUploadButton: false,
    });
  });
});
