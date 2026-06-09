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

type UploadFailureRecoveryActionParams = {
  failureCode?: string | null;
  hasExpiredUploadTarget: boolean;
  hasLinkedDraft: boolean;
  hasUploadTarget: boolean;
  isUploadDraftError: boolean;
  status?: UploadLifecycleStatus;
};

export type UploadFailureRecoveryAction = {
  kind: 'retry-upload' | 'refresh-slot' | 're-record';
  label: string;
  summary: string;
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

const uploadGrantExpiredFailureCodes = new Set([
  'upload_expired',
  'upload_grant_expired',
]);

export function getUploadFailureRecoveryAction(
  params: UploadFailureRecoveryActionParams,
): UploadFailureRecoveryAction | null {
  const hasFailedLifecycle = params.status === 'failed';
  const lostUploadTarget =
    !params.hasUploadTarget ||
    params.hasExpiredUploadTarget ||
    uploadGrantExpiredFailureCodes.has(params.failureCode ?? '');
  const hasLocalRecoveryFailure =
    params.hasLinkedDraft &&
    params.status === 'waiting_for_upload' &&
    lostUploadTarget;

  if (
    !params.isUploadDraftError &&
    !hasFailedLifecycle &&
    !hasLocalRecoveryFailure
  ) {
    return null;
  }

  if (!params.hasLinkedDraft) {
    return {
      kind: 're-record',
      label: 'Record a new circle',
      summary:
        'This upload cannot be retried from this device because the saved draft is no longer here.',
    };
  }

  if (lostUploadTarget || hasFailedLifecycle) {
    return {
      kind: 'refresh-slot',
      label: 'Try again',
      summary:
        'Your saved draft is still on this device. Circle will create a fresh publishing link and send it again.',
    };
  }

  return {
    kind: 'retry-upload',
    label: 'Try again',
    summary:
      'Your saved draft is still on this device. Circle can send it again with the current publishing link.',
  };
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
