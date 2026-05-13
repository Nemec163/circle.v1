import type {
  UploadLifecycleStatus,
  UploadModerationStatus,
} from '@circle/contracts';

export type UploadStatusTone = 'default' | 'success' | 'danger';

export function getUploadStatusTitle(
  status?: UploadLifecycleStatus,
  moderationStatus?: UploadModerationStatus,
) {
  switch (status) {
    case 'failed':
      return 'Upload failed';
    case 'processing':
      return 'Publishing';
    case 'ready':
      return getModerationAwareTitle(moderationStatus);
    case 'waiting_for_upload':
      return 'Ready to publish';
    case 'uploading':
      return 'Publishing';
    default:
      return 'Preparing';
  }
}

export function getUploadStatusLabel(
  status?: UploadLifecycleStatus,
  moderationStatus?: UploadModerationStatus,
) {
  switch (status) {
    case 'failed':
      return 'Failed';
    case 'processing':
      return 'Publishing';
    case 'ready':
      return getUploadModerationLabel(moderationStatus);
    case 'uploading':
      return 'Publishing';
    case 'waiting_for_upload':
      return 'Ready';
    default:
      return 'Preparing';
  }
}

export function getUploadStatusCopy(
  status?: UploadLifecycleStatus,
  failureMessage?: string | null,
  moderationStatus?: UploadModerationStatus,
) {
  switch (status) {
    case 'failed':
      return failureMessage ?? 'Check your connection and try again.';
    case 'processing':
      return 'Your circle is saved. Review will start shortly.';
    case 'ready':
      return getModerationAwareCopy(moderationStatus);
    case 'waiting_for_upload':
      return 'Send this circle now.';
    case 'uploading':
      return 'Keep this screen open until upload finishes.';
    default:
      return 'Checking status.';
  }
}

export function getUploadStatusTone(
  status?: UploadLifecycleStatus,
  moderationStatus?: UploadModerationStatus,
): UploadStatusTone {
  if (status === 'failed' || moderationStatus === 'rejected') {
    return 'danger';
  }

  if (moderationStatus === 'published') {
    return 'success';
  }

  return 'default';
}

export function getUploadModerationLabel(
  moderationStatus?: UploadModerationStatus,
) {
  switch (moderationStatus) {
    case 'published':
      return 'Published';
    case 'rejected':
      return 'Rejected';
    default:
      return 'Under review';
  }
}

function getModerationAwareTitle(moderationStatus?: UploadModerationStatus) {
  switch (moderationStatus) {
    case 'published':
      return 'Published';
    case 'rejected':
      return 'Not published';
    default:
      return 'Under review';
  }
}

function getModerationAwareCopy(moderationStatus?: UploadModerationStatus) {
  switch (moderationStatus) {
    case 'published':
      return 'Your circle is live in the feed.';
    case 'rejected':
      return 'This circle was not approved.';
    default:
      return 'Your circle is saved and waiting for moderation.';
  }
}
