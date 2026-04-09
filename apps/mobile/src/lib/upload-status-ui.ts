import type { UploadLifecycleStatus } from '@circle/contracts';

export function getUploadStatusTitle(status?: UploadLifecycleStatus) {
  switch (status) {
    case 'failed':
      return 'Upload needs attention';
    case 'processing':
      return 'Processing your circle…';
    case 'ready':
      return 'Your circle is waiting for review';
    case 'waiting_for_upload':
      return 'Upload is ready to start';
    case 'uploading':
      return 'Uploading your circle…';
    default:
      return 'Preparing your circle...';
  }
}

export function getUploadStatusLabel(status?: UploadLifecycleStatus) {
  switch (status) {
    case 'failed':
      return 'Failed';
    case 'processing':
      return 'Processing';
    case 'ready':
      return 'Under review';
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
) {
  switch (status) {
    case 'failed':
      return failureMessage ?? 'The upload needs to be retried.';
    case 'processing':
      return 'Server truth is catching up while Mux finishes processing.';
    case 'ready':
      return 'The uploader can see this status immediately, even while the clip stays shadowed from the public feed.';
    case 'waiting_for_upload':
      return 'The upload slot exists. Once transport finishes, this screen should keep telling the user what happened next.';
    case 'uploading':
      return 'The device is still sending bytes to the upload target.';
    default:
      return 'We are recovering the latest known status now.';
  }
}
