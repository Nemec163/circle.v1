import { describe, expect, it } from 'vitest';

import {
  formatRecoveryPermissionLabel,
  getPermissionRequirementCopy,
  getRecordingPermissionState,
  parseRecoveryPermissionStatus,
  serializeRecoveryPermissionStatus,
} from './recording-permissions';

describe('recording permission helpers', () => {
  it('treats missing permissions as requiring both camera and microphone', () => {
    expect(getRecordingPermissionState(null, undefined)).toBe(
      'camera_and_microphone_required',
    );
  });

  it('detects when only camera access is still missing', () => {
    expect(
      getRecordingPermissionState({ granted: false }, { granted: true }),
    ).toBe('camera_required');
  });

  it('detects when only microphone access is still missing', () => {
    expect(
      getRecordingPermissionState({ granted: true }, { granted: false }),
    ).toBe('microphone_required');
  });

  it('treats both granted permissions as recording-ready', () => {
    expect(
      getRecordingPermissionState({ granted: true }, { granted: true }),
    ).toBe('ready');
    expect(getPermissionRequirementCopy('ready')).toContain('ready');
  });

  it('parses and serializes recovery permission params safely', () => {
    expect(parseRecoveryPermissionStatus('granted')).toBe('granted');
    expect(parseRecoveryPermissionStatus(['denied', 'granted'])).toBe('denied');
    expect(parseRecoveryPermissionStatus('unexpected')).toBe('undetermined');
    expect(serializeRecoveryPermissionStatus(true)).toBe('granted');
    expect(serializeRecoveryPermissionStatus(false)).toBe('denied');
    expect(serializeRecoveryPermissionStatus(undefined)).toBe('undetermined');
    expect(formatRecoveryPermissionLabel('granted')).toBe('Allowed');
    expect(formatRecoveryPermissionLabel('denied')).toBe('Denied');
  });
});
