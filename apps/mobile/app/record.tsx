import { useEffect, useRef, useState } from 'react';

import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
} from 'expo-camera';
import * as Device from 'expo-device';
import { Link, useRouter } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { useCreateUploadIntent } from '../src/hooks/use-create-upload-intent';
import {
  getPermissionRequirementCopy,
  getRecordingPermissionState,
  serializeRecoveryPermissionStatus,
} from '../src/lib/recording-permissions';
import { recordingDraftStorage } from '../src/lib/recording-draft-storage';
import { linkRecordingDraftToUpload } from '../src/lib/recording-draft';
import {
  getCameraUnavailableMessage,
  shouldProbeCameraAvailability,
} from '../src/lib/recording-availability';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { buildUploadIntentRequestWithPreflight } from '../src/lib/upload-preflight';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function RecordScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView | null>(null);
  const configQuery = useRuntimeConfig(true);
  const config = configQuery.data;
  const lastUploadId = useMobileShellStore((state) => state.lastUploadId);
  const recordingDraft = useMobileShellStore((state) => state.recordingDraft);
  const clearRecordingDraftState = useMobileShellStore(
    (state) => state.clearRecordingDraft,
  );
  const setRecordingDraft = useMobileShellStore(
    (state) => state.setRecordingDraft,
  );
  const createUploadIntent = useCreateUploadIntent();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [microphonePermission, requestMicrophonePermission] =
    useMicrophonePermissions();
  const [facing, setFacing] = useState<CameraType>('front');
  const [cameraAvailable, setCameraAvailable] = useState<boolean | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordingState, setRecordingState] = useState<
    'idle' | 'recording' | 'stopping'
  >('idle');
  const permissionState = getRecordingPermissionState(
    cameraPermission,
    microphonePermission,
  );
  const permissionsReady = permissionState === 'ready';
  const canShowCamera = permissionsReady && cameraAvailable !== false;

  useEffect(() => {
    return () => {
      if (recordingState !== 'idle') {
        cameraRef.current?.stopRecording();
      }
    };
  }, [recordingState]);

  useEffect(() => {
    if (!permissionsReady) {
      setCameraAvailable(null);
      setCameraReady(false);
      return;
    }

    if (!shouldProbeCameraAvailability(Platform.OS, Device.isDevice)) {
      setCameraAvailable(true);
      setRecordError(null);
      return;
    }

    let active = true;

    void CameraView.isAvailableAsync()
      .then((available) => {
        if (!active) {
          return;
        }

        setCameraAvailable(available);

        if (!available) {
          setRecordError(
            getCameraUnavailableMessage(Platform.OS, Device.isDevice),
          );
          setCameraReady(false);
          return;
        }

        setRecordError(null);
      })
      .catch(() => {
        if (!active) {
          return;
        }

        setCameraAvailable(false);
        setRecordError(
          getCameraUnavailableMessage(Platform.OS, Device.isDevice),
        );
      });

    return () => {
      active = false;
    };
  }, [permissionsReady]);

  return (
    <ScreenShell
      eyebrow="Record"
      title="Camera preview"
      description="Record a short circle, then publish when you are ready."
    >
      <View style={styles.preview}>
        {canShowCamera ? (
          <CameraView
            ref={cameraRef}
            facing={facing}
            mode="video"
            mirror={facing === 'front'}
            mute={false}
            responsiveOrientationWhenOrientationLocked
            onCameraReady={() => setCameraReady(true)}
            onMountError={(event) => {
              setRecordError(event.message);
              setCameraAvailable(false);
              setCameraReady(false);
            }}
            style={styles.camera}
            videoQuality="720p"
          />
        ) : (
          <View style={styles.placeholderPreview}>
            <View style={styles.innerCircle} />
          </View>
        )}
        <View pointerEvents="none" style={styles.previewFrame} />
      </View>
      <View style={styles.controls}>
        <Text style={styles.controlLabel}>
          Max {config?.recording.maxDurationSeconds ?? 30}s • Countdown{' '}
          {config?.recording.countdownSeconds ?? 3}s
        </Text>
        <Text style={styles.controlLabel}>
          {getPermissionRequirementCopy(permissionState)}
        </Text>
        {!permissionsReady ? (
          <Pressable
            accessibilityHint="Requests camera and microphone permissions only when you intentionally start recording."
            accessibilityLabel="Enable camera and microphone"
            accessibilityRole="button"
            onPress={() => void requestRecordPermissions()}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Enable camera and mic</Text>
          </Pressable>
        ) : null}
        {canShowCamera ? (
          <View style={styles.inlineActions}>
            <Pressable
              accessibilityHint="Switches between the front and back cameras."
              accessibilityLabel="Flip camera"
              accessibilityRole="button"
              onPress={() =>
                setFacing((current) => (current === 'back' ? 'front' : 'back'))
              }
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Flip camera</Text>
            </Pressable>
            <Pressable
              accessibilityHint="Starts recording a short local draft."
              accessibilityLabel={
                recordingState === 'recording'
                  ? 'Recording in progress'
                  : cameraReady
                    ? 'Start recording'
                    : 'Preparing camera'
              }
              accessibilityRole="button"
              disabled={!cameraReady || recordingState !== 'idle'}
              onPress={() => void startRecording()}
              style={[
                styles.primaryButton,
                (!cameraReady || recordingState !== 'idle') &&
                  styles.primaryButtonDisabled,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {recordingState === 'recording'
                  ? 'Recording…'
                  : cameraReady
                    ? 'Start recording'
                    : 'Preparing camera…'}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {permissionsReady && cameraAvailable === false ? (
          <Text style={styles.errorText}>
            {recordError ?? getCameraUnavailableMessage(Platform.OS)}
          </Text>
        ) : null}
        {recordingState !== 'idle' ? (
          <Pressable
            accessibilityHint="Stops the current recording and saves the local draft."
            accessibilityLabel="Stop recording"
            accessibilityRole="button"
            onPress={stopRecording}
            style={styles.recordingButton}
          >
            <Text style={styles.recordingButtonText}>
              {recordingState === 'stopping' ? 'Stopping…' : 'Stop recording'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.controls}>
        <Text style={styles.controlLabel}>
          Your recording stays on this device until you publish it.
        </Text>
        {recordingDraft ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Local draft saved</Text>
            <Text style={styles.controlLabel}>
              Publish this draft to start upload and review. You can come back
              to its status anytime.
            </Text>
            <Text style={styles.mono}>{recordingDraft.uri}</Text>
            <View style={styles.inlineActions}>
              <Pressable
                accessibilityHint="Prepares this saved draft for publishing and opens its upload status screen."
                accessibilityLabel="Publish draft"
                accessibilityRole="button"
                disabled={createUploadIntent.isPending}
                onPress={() => {
                  void prepareUploadSlot();
                }}
                style={[
                  styles.primaryButton,
                  createUploadIntent.isPending && styles.primaryButtonDisabled,
                ]}
              >
                <Text style={styles.primaryButtonText}>
                  {createUploadIntent.isPending
                    ? 'Preparing…'
                    : 'Publish draft'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityHint="Removes the saved local draft from recovery."
                accessibilityLabel="Discard draft"
                accessibilityRole="button"
                onPress={discardRecordingDraft}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>Discard draft</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Text style={styles.controlLabel}>
            Finish a recording to save a local draft first.
          </Text>
        )}
        {createUploadIntent.isError ? (
          <Text style={styles.errorText}>
            {createUploadIntent.error instanceof Error
              ? createUploadIntent.error.message
              : 'Could not prepare the upload.'}
          </Text>
        ) : null}
        {recordError ? (
          <Text style={styles.errorText}>{recordError}</Text>
        ) : null}
        {lastUploadId ? (
          <Link
            accessibilityHint="Returns to the latest upload status screen."
            accessibilityLabel="Reopen latest upload"
            accessibilityRole="link"
            href={`/upload/${lastUploadId}`}
            style={styles.linkChip}
          >
            Reopen latest upload
          </Link>
        ) : null}
      </View>
    </ScreenShell>
  );

  async function requestRecordPermissions() {
    setRecordError(null);

    const nextCameraPermission = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission();
    const nextMicrophonePermission = microphonePermission?.granted
      ? microphonePermission
      : await requestMicrophonePermission();

    if (nextCameraPermission.granted && nextMicrophonePermission.granted) {
      return;
    }

    router.push({
      pathname: '/permissions',
      params: {
        camera: serializeRecoveryPermissionStatus(nextCameraPermission.granted),
        microphone: serializeRecoveryPermissionStatus(
          nextMicrophonePermission.granted,
        ),
      },
    });
  }

  async function prepareUploadSlot() {
    if (!recordingDraft) {
      return;
    }

    setRecordError(null);

    try {
      const requestBody = await buildUploadIntentRequestWithPreflight(
        recordingDraft.uri,
      );

      createUploadIntent.mutate(requestBody, {
        onSuccess: async (uploadIntent) => {
          const linkedDraft = linkRecordingDraftToUpload(
            recordingDraft,
            uploadIntent.uploadId,
          );

          setRecordingDraft(linkedDraft);
          await recordingDraftStorage.setDraft(linkedDraft);
          router.push(`/upload/${uploadIntent.uploadId}`);
        },
      });
    } catch (error) {
      setRecordError(
        error instanceof Error
          ? error.message
          : 'Circle could not prepare this upload draft.',
      );
    }
  }

  async function startRecording() {
    if (permissionState !== 'ready') {
      await requestRecordPermissions();
      return;
    }

    if (!cameraRef.current || recordingState !== 'idle') {
      return;
    }

    discardRecordingDraft();
    setRecordError(null);
    setRecordingState('recording');

    try {
      const clip = await cameraRef.current.recordAsync({
        maxDuration: config?.recording.maxDurationSeconds ?? 30,
      });

      if (!clip?.uri) {
        throw new Error('The recording finished without a saved draft file.');
      }

      const nextDraft = {
        uri: clip.uri,
        linkedUploadId: null,
      };

      setRecordingDraft(nextDraft);
      await recordingDraftStorage.setDraft(nextDraft);
    } catch (error) {
      setRecordError(
        error instanceof Error
          ? error.message
          : 'The recording could not be saved.',
      );
    } finally {
      setRecordingState('idle');
    }
  }

  function stopRecording() {
    if (!cameraRef.current || recordingState !== 'recording') {
      return;
    }

    setRecordingState('stopping');
    cameraRef.current.stopRecording();
  }

  function discardRecordingDraft() {
    clearRecordingDraftState();
    void recordingDraftStorage.clearDraft();
  }
}

const styles = StyleSheet.create({
  preview: {
    alignSelf: 'center',
    width: 320,
    height: 320,
    backgroundColor: colors.surface1,
    borderRadius: 160,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  camera: {
    width: '100%',
    height: '100%',
  },
  placeholderPreview: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewFrame: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    borderWidth: 2,
    borderColor: colors.textPrimary,
    opacity: 0.7,
  },
  innerCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.textPrimary,
  },
  controls: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 20,
    gap: 12,
  },
  card: {
    gap: 12,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  controlLabel: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  mono: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 20,
  },
  inlineActions: {
    gap: 12,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  recordingButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.recording,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  recordingButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
    lineHeight: 20,
  },
  linkChip: {
    alignSelf: 'flex-start',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
});
