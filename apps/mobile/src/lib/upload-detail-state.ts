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

type UploadDraftPreviewParams = {
  hasLinkedDraft: boolean;
  isUploading: boolean;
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
  const showLocalDraftCard =
    params.status === 'waiting_for_upload' &&
    (!params.hasLinkedDraft || !params.hasUploadTarget);

  if (params.isUploading) {
    return {
      copy: `${params.progressPercent}% uploaded. Keep this screen open.`,
      label: `${params.progressPercent}%`,
      localDraftCopy: getLocalDraftCopy(
        params.hasLinkedDraft,
        params.hasUploadTarget,
      ),
      showLocalDraftCard,
      showProgressBar: true,
      showRecordNewDraftLink: false,
      showUploadButton,
      title: 'Publishing',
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

export function shouldShowUploadDraftPreview(params: UploadDraftPreviewParams) {
  if (!params.hasLinkedDraft) {
    return false;
  }

  if (params.isUploading || !params.status) {
    return true;
  }

  return params.status === 'waiting_for_upload' || params.status === 'failed';
}

function getLocalDraftCopy(hasLinkedDraft: boolean, hasUploadTarget: boolean) {
  if (hasLinkedDraft) {
    if (!hasUploadTarget) {
      return 'Create a fresh link to publish this saved circle.';
    }

    return 'Ready on this device.';
  }

  return 'Record again to publish.';
}

function createRecoveryState(label: string): UploadDetailState {
  return {
    copy: 'Checking status.',
    label,
    localDraftCopy: null,
    showLocalDraftCard: false,
    showProgressBar: false,
    showRecordNewDraftLink: false,
    showUploadButton: false,
    title: 'Preparing',
  };
}
