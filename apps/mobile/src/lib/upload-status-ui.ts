import type {
  UploadLifecycleStatus,
  UploadModerationStatus,
} from '@circle/contracts';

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
      return 'Server truth is catching up while Mux finishes processing.';
    case 'ready':
      return getModerationAwareCopy(moderationStatus);
    case 'waiting_for_upload':
      return 'The upload slot exists. Once transport finishes, this screen should keep telling the user what happened next.';
    case 'uploading':
      return 'The device is still sending bytes to the upload target.';
    default:
      return 'We are recovering the latest known status now.';
  }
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
      return 'This circle is published. The uploader can still reopen it here even after it starts appearing in the public feed.';
    case 'rejected':
      return 'This circle was rejected and stays out of the public feed.';
    default:
      return 'The uploader can see this status immediately, even while the clip stays shadowed from the public feed.';
  }
}
