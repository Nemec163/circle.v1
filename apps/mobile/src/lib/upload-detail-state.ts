import type {
  UploadLifecycleStatus,
  UploadModerationStatus,
} from '@circle/contracts';

import {
  getUploadStatusCopy,
  getUploadStatusLabel,
  getUploadStatusTitle,
} from './upload-status-ui';

type UploadDetailStateParams = {
  failureMessage?: string | null;
  hasLinkedDraft: boolean;
  hasUploadTarget: boolean;
  isErrorWithoutStatus: boolean;
  isLoadingWithoutStatus: boolean;
  isUploading: boolean;
  moderationStatus?: UploadModerationStatus;
  progressPercent: number;
  status?: UploadLifecycleStatus;
};

export type UploadDetailState = {
  copy: string;
  label: string;
  localDraftCopy: string | null;
  showLocalDraftCard: boolean;
  showProgressBar: boolean;
  showRecordNewDraftLink: boolean;
  showUploadButton: boolean;
  title: string;
};

export function getUploadDetailState(
  params: UploadDetailStateParams,
): UploadDetailState {
  const showUploadButton =
    params.status === 'waiting_for_upload' &&
    params.hasLinkedDraft &&
    params.hasUploadTarget;
  const showLocalDraftCard = params.status === 'waiting_for_upload';

  if (params.isUploading) {
    return {
      copy: `Sending the saved draft directly to the upload target now. ${params.progressPercent}% complete. Keep the app open until this step finishes.`,
      label: `Uploading ${params.progressPercent}%`,
      localDraftCopy: getLocalDraftCopy(
        params.hasLinkedDraft,
        params.hasUploadTarget,
      ),
      showLocalDraftCard,
      showProgressBar: true,
      showRecordNewDraftLink: false,
      showUploadButton,
      title: 'Uploading your circle…',
    };
  }

  if (params.isLoadingWithoutStatus) {
    return createRecoveryState('Loading…');
  }

  if (params.isErrorWithoutStatus) {
    return createRecoveryState('Unavailable');
  }

  return {
    copy: getUploadStatusCopy(
      params.status,
      params.failureMessage,
      params.moderationStatus,
    ),
    label: getUploadStatusLabel(params.status, params.moderationStatus),
    localDraftCopy: showLocalDraftCard
      ? getLocalDraftCopy(params.hasLinkedDraft, params.hasUploadTarget)
      : null,
    showLocalDraftCard,
    showProgressBar: false,
    showRecordNewDraftLink: params.status === 'failed',
    showUploadButton,
    title: getUploadStatusTitle(params.status, params.moderationStatus),
  };
}

function getLocalDraftCopy(hasLinkedDraft: boolean, hasUploadTarget: boolean) {
  if (hasLinkedDraft) {
    if (!hasUploadTarget) {
      return 'This saved draft is linked, but the current upload slot no longer has a direct upload target. Create a fresh upload slot before sending bytes.';
    }

    return 'This saved draft is linked to the current upload slot and can be sent now.';
  }

  return 'This upload slot is still waiting for a linked local draft. Return to record, save a clip, then create a fresh upload slot.';
}

function createRecoveryState(label: string): UploadDetailState {
  return {
    copy: 'We are recovering the latest known status now.',
    label,
    localDraftCopy: null,
    showLocalDraftCard: false,
    showProgressBar: false,
    showRecordNewDraftLink: false,
    showUploadButton: false,
    title: 'Preparing your circle...',
  };
}
