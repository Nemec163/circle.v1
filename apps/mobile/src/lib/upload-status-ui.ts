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
      return 'Upload needs attention';
    case 'processing':
      return 'Processing your circle…';
    case 'ready':
      return getModerationAwareTitle(moderationStatus);
    case 'waiting_for_upload':
      return 'Upload is ready to start';
    case 'uploading':
      return 'Uploading your circle…';
    default:
      return 'Preparing your circle...';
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
      return 'Processing';
    case 'ready':
      return getUploadModerationLabel(moderationStatus);
    case 'uploading':
      return 'Uploading';
    case 'waiting_for_upload':
      return 'Waiting for upload';
    default:
      return 'Preparing…';
  }
}

export function getUploadStatusCopy(
  status?: UploadLifecycleStatus,
  failureMessage?: string | null,
  moderationStatus?: UploadModerationStatus,
) {
  switch (status) {
    case 'failed':
      return failureMessage ?? 'The upload needs to be retried.';
    case 'processing':
      return 'Playback and moderation assets are being prepared now.';
    case 'ready':
      return getModerationAwareCopy(moderationStatus);
    case 'waiting_for_upload':
      return 'Your draft is ready to send. Keep this screen open while publishing starts.';
    case 'uploading':
      return 'This device is sending your circle now.';
    default:
      return 'We are recovering the latest known status now.';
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
      return 'Your circle is published';
    case 'rejected':
      return 'Your circle was rejected';
    default:
      return 'Your circle is waiting for review';
  }
}

function getModerationAwareCopy(moderationStatus?: UploadModerationStatus) {
  switch (moderationStatus) {
    case 'published':
      return 'This circle is published. You can still reopen its status here.';
    case 'rejected':
      return 'This circle was rejected and stays out of the public feed.';
    default:
      return 'Under review. You can still see it here while it stays out of the public feed.';
  }
}
