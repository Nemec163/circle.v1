type PermissionLike =
  | {
      granted: boolean;
    }
  | null
  | undefined;

export type RecoveryPermissionStatus = 'granted' | 'denied' | 'undetermined';

export type RecordingPermissionState =
  | 'ready'
  | 'camera_required'
  | 'microphone_required'
  | 'camera_and_microphone_required';

export function getRecordingPermissionState(
  cameraPermission: PermissionLike,
  microphonePermission: PermissionLike,
): RecordingPermissionState {
  const hasCamera = Boolean(cameraPermission?.granted);
  const hasMicrophone = Boolean(microphonePermission?.granted);

  if (hasCamera && hasMicrophone) {
    return 'ready';
  }

  if (!hasCamera && !hasMicrophone) {
    return 'camera_and_microphone_required';
  }

  return hasCamera ? 'microphone_required' : 'camera_required';
}

export function parseRecoveryPermissionStatus(
  value: string | string[] | undefined,
): RecoveryPermissionStatus {
  const normalized = Array.isArray(value) ? value[0] : value;

  if (
    normalized === 'granted' ||
    normalized === 'denied' ||
    normalized === 'undetermined'
  ) {
    return normalized;
  }

  return 'undetermined';
}

export function serializeRecoveryPermissionStatus(
  granted: boolean | null | undefined,
): RecoveryPermissionStatus {
  if (granted === true) {
    return 'granted';
  }

  if (granted === false) {
    return 'denied';
  }

  return 'undetermined';
}

export function getPermissionRequirementCopy(
  state: RecordingPermissionState,
): string {
  switch (state) {
    case 'camera_required':
      return 'Circle needs camera access only when you choose to record.';
    case 'microphone_required':
      return 'Circle needs microphone access only when you choose to record with sound.';
    case 'camera_and_microphone_required':
      return 'Circle asks for camera and microphone only when you intentionally start recording.';
    case 'ready':
      return 'Camera and microphone access are ready for recording.';
  }
}

export function formatRecoveryPermissionLabel(
  status: RecoveryPermissionStatus,
): string {
  switch (status) {
    case 'granted':
      return 'Allowed';
    case 'denied':
      return 'Denied';
    case 'undetermined':
      return 'Not asked yet';
  }
}
