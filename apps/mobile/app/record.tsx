import { useEffect, useRef, useState } from 'react';

import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
} from 'expo-camera';
import * as Device from 'expo-device';
import { type Href, useRouter } from 'expo-router';
import {
  ImageBackground,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../src/components/app-button';
import { DraftPreview } from '../src/components/draft-preview';
import { GlassSurface } from '../src/components/glass-surface';
import { Icon } from '../src/components/mobile-chrome';
import { useCreateUploadIntent } from '../src/hooks/use-create-upload-intent';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { triggerImpact, triggerNotification } from '../src/lib/haptics';
import {
  getCameraUnavailableMessage,
  shouldProbeCameraAvailability,
} from '../src/lib/recording-availability';
import { linkRecordingDraftToUpload } from '../src/lib/recording-draft';
import { recordingDraftStorage } from '../src/lib/recording-draft-storage';
import {
  getPermissionRequirementCopy,
  getRecordingPermissionState,
  serializeRecoveryPermissionStatus,
} from '../src/lib/recording-permissions';
import { buildUploadIntentRequestWithPreflight } from '../src/lib/upload-preflight';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

const RECORDING_CAP_SECONDS = 15;
const RECORD_PREVIEW_IMAGE =
  'https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=900&auto=format&fit=crop';

export default function RecordScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView | null>(null);
  const insets = useSafeAreaInsets();
  const configQuery = useRuntimeConfig(true);
  const config = configQuery.data;
  const maxDurationSeconds = Math.min(
    config?.recording.maxDurationSeconds ?? RECORDING_CAP_SECONDS,
    RECORDING_CAP_SECONDS,
  );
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
  const permissionState = getRecordingPermissionState(
    cameraPermission,
    microphonePermission,
  );
  const permissionsReady = permissionState === 'ready';
  const [facing, setFacing] = useState<CameraType>('front');
  const [cameraAvailable, setCameraAvailable] = useState<boolean | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordingState, setRecordingState] = useState<
    'idle' | 'recording' | 'stopping'
  >('idle');
  const recordingStateRef = useRef(recordingState);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [composeOpen, setComposeOpen] = useState(false);
  const isRecording = recordingState !== 'idle';
  const canShowCamera = permissionsReady && cameraAvailable !== false;
  const shouldMountCamera = canShowCamera && !composeOpen;
  const effectiveDurationSeconds = maxDurationSeconds;
  const recordProgress = Math.min(
    elapsedMs / Math.max(effectiveDurationSeconds * 1000, 1),
    1,
  );
  const timeLabel = formatRecordClock(elapsedMs, effectiveDurationSeconds);

  useEffect(() => {
    if (!recordingDraft && composeOpen) {
      setComposeOpen(false);
    }
  }, [composeOpen, recordingDraft]);

  useEffect(() => {
    if (!shouldMountCamera) {
      setCameraReady(false);
      setTorchEnabled(false);
    }
  }, [shouldMountCamera]);

  useEffect(() => {
    recordingStateRef.current = recordingState;
  }, [recordingState]);

  useEffect(() => {
    return () => {
      if (recordingStateRef.current !== 'idle') {
        cameraRef.current?.stopRecording();
      }
    };
  }, []);

  useEffect(() => {
    if (facing !== 'back') {
      setTorchEnabled(false);
    }
  }, [facing]);

  useEffect(() => {
    if (recordingState !== 'recording') {
      return;
    }

    const startedAt = Date.now();

    const interval = setInterval(() => {
      setElapsedMs(
        Math.min(Date.now() - startedAt, effectiveDurationSeconds * 1000),
      );
    }, 50);

    return () => {
      clearInterval(interval);
    };
  }, [effectiveDurationSeconds, recordingState]);

  useEffect(() => {
    if (!permissionsReady) {
      setCameraAvailable(null);
      setCameraReady(false);
      setTorchEnabled(false);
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
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.safeArea}
      testID="screen.record"
    >
      <View style={styles.cameraSurface}>
        {shouldMountCamera ? (
          <CameraView
            ref={cameraRef}
            enableTorch={torchEnabled && facing === 'back'}
            facing={facing}
            mirror={facing === 'front'}
            mode="video"
            mute={false}
            onCameraReady={() => setCameraReady(true)}
            onMountError={(event) => {
              setRecordError(event.message);
              setCameraAvailable(false);
              setCameraReady(false);
            }}
            responsiveOrientationWhenOrientationLocked={false}
            style={styles.camera}
            videoQuality="720p"
          />
        ) : (
          <ImageBackground
            source={{ uri: RECORD_PREVIEW_IMAGE }}
            style={styles.placeholderPreview}
          >
            <View style={[styles.placeholderTextureA, styles.nonInteractive]} />
            <View style={[styles.placeholderTextureB, styles.nonInteractive]} />
            <View style={[styles.placeholderTextureC, styles.nonInteractive]} />
            {!permissionsReady ? (
              <View style={styles.placeholderCenter}>
                <Text style={styles.placeholderLabel}>Enable camera</Text>
                <Text style={styles.placeholderBody}>
                  {getPermissionRequirementCopy(permissionState)}
                </Text>
                <Pressable
                  accessibilityHint="Requests camera and microphone permissions."
                  accessibilityLabel="Enable camera and microphone"
                  accessibilityRole="button"
                  onPress={() => void requestRecordPermissions()}
                  style={styles.placeholderButton}
                  testID="record.enable-permissions"
                >
                  <Text style={styles.placeholderButtonText}>
                    Enable camera and mic
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </ImageBackground>
        )}
        <View style={[styles.previewOverlay, styles.nonInteractive]} />

        <View
          style={[
            styles.closeButtonWrap,
            { top: Math.max(insets.top, 12) + 12 },
          ]}
        >
          <RecordGlassIconButton
            accessibilityLabel="Close"
            icon="close"
            onPress={() => router.replace('/')}
            testID="record.close"
          />
        </View>

        <View
          style={[
            styles.timerPill,
            isRecording && styles.timerPillRecording,
            { top: Math.max(insets.top, 12) + 14 },
          ]}
        >
          <View
            style={[styles.timerDot, isRecording && styles.timerDotRecording]}
          />
          <Text style={styles.timerText}>
            {timeLabel.current}
            <Text style={styles.timerMuted}> / {timeLabel.total}</Text>
          </Text>
        </View>

        <View
          style={[styles.toolsRow, { top: Math.max(insets.top + 120, 142) }]}
        >
          <RecordGlassIconButton
            accessibilityHint="Switches between the front and back cameras."
            accessibilityLabel="Flip camera"
            icon="cameraswitch"
            onPress={() =>
              setFacing((current) => (current === 'back' ? 'front' : 'back'))
            }
            testID="record.flip-camera"
          />
          <RecordGlassIconButton
            accessibilityHint="Toggles the rear camera torch."
            accessibilityLabel={
              torchEnabled ? 'Turn flash off' : 'Turn flash on'
            }
            accessibilityState={{
              disabled: !permissionsReady || isRecording,
              selected: torchEnabled,
            }}
            disabled={!permissionsReady || isRecording}
            icon="bolt"
            onPress={toggleTorch}
            testID="record.toggle-flash"
          />
        </View>

        <View pointerEvents="none" style={styles.bottomScrim}>
          <View style={styles.bottomScrimBase} />
          <View style={styles.bottomScrimFade} />
        </View>

        <View
          style={[
            styles.errorStack,
            { bottom: Math.max(insets.bottom, 16) + 100 },
          ]}
        >
          {permissionsReady && cameraAvailable === false ? (
            <Text style={styles.errorText}>
              {recordError ??
                getCameraUnavailableMessage(Platform.OS, Device.isDevice)}
            </Text>
          ) : null}
          {recordError && !(permissionsReady && cameraAvailable === false) ? (
            <Text style={styles.errorText}>{recordError}</Text>
          ) : null}
          {createUploadIntent.isError ? (
            <Text style={styles.errorText}>
              {createUploadIntent.error instanceof Error
                ? createUploadIntent.error.message
                : 'Could not prepare the upload.'}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.dockRow,
            { paddingBottom: Math.max(insets.bottom, 16) + 18 },
          ]}
        >
          <Pressable
            accessibilityHint="Opens your upload recovery list."
            accessibilityLabel="Open uploads"
            accessibilityRole="button"
            onPress={() => router.push('/profile/uploads')}
            style={styles.sideDockButton}
            testID="record.open-uploads"
          >
            <Icon name="photo_library" size={22} />
          </Pressable>
          <Pressable
            accessibilityHint={
              isRecording
                ? 'Release to stop recording and save the local draft.'
                : 'Hold to record a short circle.'
            }
            accessibilityLabel={
              isRecording
                ? recordingState === 'stopping'
                  ? 'Finishing recording'
                  : 'Release to stop recording'
                : cameraReady
                  ? 'Hold to record'
                  : 'Preparing camera'
            }
            accessibilityRole="button"
            disabled={
              recordingState === 'stopping' ||
              (!isRecording && permissionsReady && !cameraReady)
            }
            onPressIn={() => {
              if (!isRecording) {
                void beginRecording();
              }
            }}
            onPressOut={stopRecording}
            style={[
              styles.shutterButton,
              isRecording && styles.shutterButtonRecording,
              (recordingState === 'stopping' ||
                (!isRecording && permissionsReady && !cameraReady)) &&
                styles.shutterButtonDisabled,
            ]}
            testID="record.shutter"
          >
            <View
              pointerEvents="none"
              style={[
                styles.shutterCountdownRing,
                isRecording && styles.shutterCountdownRingRecording,
                { opacity: Math.max(recordProgress, 0.18) },
              ]}
            />
            <View
              style={[
                styles.shutterInner,
                isRecording && styles.shutterInnerRecording,
              ]}
            />
            <Text style={styles.shutterText}>
              {isRecording ? timeLabel.current : 'Record'}
            </Text>
          </Pressable>
          {recordingDraft ? (
            <Pressable
              accessibilityHint="Opens publishing for the saved circle."
              accessibilityLabel="Publish saved circle"
              accessibilityRole="button"
              onPress={() => setComposeOpen(true)}
              style={styles.sideDockButton}
              testID="record.publish-draft"
            >
              <Icon name="check" size={23} />
            </Pressable>
          ) : (
            <View style={styles.sideDockSpacer} />
          )}
        </View>
      </View>

      <Modal
        animationType="slide"
        onRequestClose={() => setComposeOpen(false)}
        transparent
        visible={composeOpen}
      >
        <View style={styles.sheetScrim} testID="record.compose-sheet">
          <Pressable
            accessibilityLabel="Close compose sheet"
            accessibilityRole="button"
            onPress={() => setComposeOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <GlassSurface
            shape={shape.radiusSheet}
            style={[
              styles.sheetPanel,
              { paddingBottom: Math.max(24, insets.bottom + 16) },
            ]}
            variant="regular"
          >
            <View style={styles.sheetGrip} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Ready to publish</Text>
              <Pressable
                accessibilityLabel="Close compose sheet"
                accessibilityRole="button"
                onPress={() => setComposeOpen(false)}
                style={styles.sheetCloseButton}
                testID="record.compose-close"
              >
                <Icon name="close" size={22} />
              </Pressable>
            </View>
            <ScrollView
              bounces={false}
              contentContainerStyle={styles.sheetContent}
              showsVerticalScrollIndicator={false}
            >
              {recordingDraft ? (
                <View style={styles.sheetPreviewRow}>
                  <DraftPreview
                    testID="record.compose-draft-preview"
                    uri={recordingDraft.uri}
                  />
                  <Text style={styles.sheetPreviewTitle}>Circle saved</Text>
                  <Text style={styles.sheetPreviewBody}>
                    Publish now. It will stay under review until moderation
                    finishes.
                  </Text>
                </View>
              ) : null}

              <View style={styles.sheetActionRow}>
                <AppButton
                  accessibilityLabel="Discard draft"
                  label="Discard"
                  onPress={() => {
                    discardRecordingDraft();
                    setComposeOpen(false);
                  }}
                  size="large"
                  style={styles.sheetActionButton}
                  surface="solid"
                  testID="record.discard-draft"
                  variant="secondary"
                />
                <AppButton
                  accessibilityLabel="Publish"
                  disabled={!recordingDraft || createUploadIntent.isPending}
                  label={
                    createUploadIntent.isPending ? 'Publishing…' : 'Publish'
                  }
                  loading={createUploadIntent.isPending}
                  onPress={() => {
                    void prepareUploadSlot();
                  }}
                  size="large"
                  style={styles.sheetActionButton}
                  testID="record.sheet-create-upload-slot"
                  variant="primary"
                />
              </View>
            </ScrollView>
          </GlassSurface>
        </View>
      </Modal>
    </SafeAreaView>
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

          void triggerNotification('success');
          setRecordingDraft(linkedDraft);
          await recordingDraftStorage.setDraft(linkedDraft);
          setComposeOpen(false);
          router.push({
            pathname: '/upload/[id]',
            params: { id: uploadIntent.uploadId },
          } as unknown as Href);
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

    if (!cameraRef.current || recordingStateRef.current !== 'idle') {
      return;
    }

    discardRecordingDraft();
    setComposeOpen(false);
    setElapsedMs(0);
    setRecordError(null);
    setRecordingStatus('recording');
    void triggerImpact('medium');

    try {
      const clip = await cameraRef.current.recordAsync({
        maxDuration: effectiveDurationSeconds,
      });

      if (!clip?.uri) {
        throw new Error('The recording finished without a saved draft file.');
      }

      const nextDraft = {
        linkedUploadId: null,
        uri: clip.uri,
      };

      setRecordingDraft(nextDraft);
      await recordingDraftStorage.setDraft(nextDraft);
      setComposeOpen(true);
    } catch (error) {
      setRecordError(
        error instanceof Error
          ? error.message
          : 'The recording could not be saved.',
      );
    } finally {
      setRecordingStatus('idle');
    }
  }

  async function beginRecording() {
    if (permissionState !== 'ready') {
      await requestRecordPermissions();
      return;
    }

    if (recordingStateRef.current !== 'idle') {
      return;
    }

    setRecordError(null);
    setElapsedMs(0);
    await startRecording();
  }

  function stopRecording() {
    if (!cameraRef.current || recordingStateRef.current !== 'recording') {
      return;
    }

    setRecordingStatus('stopping');
    void triggerImpact('light');
    cameraRef.current.stopRecording();
  }

  function discardRecordingDraft() {
    clearRecordingDraftState();
    void recordingDraftStorage.clearDraft();
  }

  function toggleTorch() {
    if (!permissionsReady || isRecording) {
      return;
    }

    if (facing !== 'back') {
      setFacing('back');
      setTorchEnabled(true);
      return;
    }

    setTorchEnabled((current) => !current);
  }

  function setRecordingStatus(nextState: 'idle' | 'recording' | 'stopping') {
    recordingStateRef.current = nextState;
    setRecordingState(nextState);
  }
}

function RecordGlassIconButton({
  accessibilityHint,
  accessibilityLabel,
  accessibilityState,
  disabled = false,
  icon,
  onPress,
  testID,
}: {
  accessibilityHint?: string;
  accessibilityLabel: string;
  accessibilityState?: {
    disabled?: boolean;
    selected?: boolean;
  };
  disabled?: boolean;
  icon: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ ...(accessibilityState ?? {}), disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.toolButton,
        pressed && !disabled && styles.pressed,
        disabled && styles.toolButtonDisabled,
      ]}
      testID={testID}
    >
      <GlassSurface
        dimUnderlay
        pointerEvents="none"
        shape="capsule"
        style={StyleSheet.absoluteFill}
        variant="clear"
      />
      <Icon name={icon} size={23} />
    </Pressable>
  );
}

function formatRecordClock(elapsedMs: number, durationSeconds: number) {
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const elapsedCentiseconds = Math.floor((elapsedMs % 1000) / 10);

  return {
    current: `${String(elapsedSeconds).padStart(2, '0')}:${String(
      elapsedCentiseconds,
    ).padStart(2, '0')}`,
    total: `00:${String(durationSeconds).padStart(2, '0')}`,
  };
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.backgroundMedia,
  },
  cameraSurface: {
    flex: 1,
    backgroundColor: colors.backgroundMedia,
    overflow: 'hidden',
  },
  camera: {
    ...StyleSheet.absoluteFillObject,
  },
  placeholderPreview: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.surface1,
    justifyContent: 'center',
  },
  placeholderTextureA: {
    position: 'absolute',
    backgroundColor: colors.glassFill,
    borderRadius: 120,
    height: 240,
    left: -48,
    top: 20,
    width: 240,
  },
  placeholderTextureB: {
    position: 'absolute',
    backgroundColor: colors.surfaceOverlay,
    borderRadius: 160,
    bottom: -56,
    height: 280,
    right: -42,
    width: 280,
  },
  placeholderTextureC: {
    position: 'absolute',
    backgroundColor: colors.glassFill,
    height: 420,
    left: 128,
    opacity: 0.64,
    top: -42,
    transform: [{ rotate: '18deg' }],
    width: 88,
  },
  placeholderCenter: {
    alignItems: 'center',
    gap: 8,
    maxWidth: 320,
    paddingHorizontal: 32,
  },
  placeholderLabel: {
    ...typography.title2,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  placeholderBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  placeholderButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.pillRadius,
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  placeholderButtonText: {
    ...typography.footnote,
    color: colors.backgroundMedia,
    fontWeight: '600',
  },
  nonInteractive: {
    pointerEvents: 'none',
  },
  previewOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrimSoft,
    opacity: 0.18,
  },
  closeButtonWrap: {
    left: 16,
    position: 'absolute',
    zIndex: 40,
  },
  timerPill: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.scrimSoft,
    borderColor: colors.glassBorder,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    position: 'absolute',
    zIndex: 25,
  },
  timerPillRecording: {
    backgroundColor: colors.scrimStrong,
  },
  timerDot: {
    backgroundColor: colors.textSecondary,
    borderRadius: shape.circleRadius,
    height: 8,
    width: 8,
  },
  timerDotRecording: {
    backgroundColor: colors.recording,
  },
  timerText: {
    ...typography.subheadline,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  timerMuted: {
    color: colors.textSecondary,
  },
  toolsRow: {
    flexDirection: 'column',
    gap: 12,
    position: 'absolute',
    right: 16,
    zIndex: 30,
  },
  toolButton: {
    alignItems: 'center',
    borderRadius: shape.circleRadius,
    height: 44,
    justifyContent: 'center',
    minWidth: 44,
    overflow: 'hidden',
    position: 'relative',
    width: 44,
  },
  toolButtonDisabled: {
    opacity: 0.45,
  },
  bottomScrim: {
    bottom: 0,
    height: 246,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  bottomScrimBase: {
    backgroundColor: colors.scrimSoft,
    bottom: 0,
    height: 168,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  bottomScrimFade: {
    backgroundColor: colors.scrimStrong,
    bottom: 132,
    height: 114,
    left: 0,
    opacity: 0.16,
    position: 'absolute',
    right: 0,
  },
  errorStack: {
    alignItems: 'center',
    gap: 6,
    left: 24,
    position: 'absolute',
    right: 24,
    zIndex: 35,
  },
  dockRow: {
    alignItems: 'center',
    bottom: 0,
    flexDirection: 'row',
    gap: 16,
    justifyContent: 'space-between',
    left: 0,
    paddingHorizontal: 24,
    position: 'absolute',
    right: 0,
    zIndex: 35,
  },
  sideDockButton: {
    alignItems: 'center',
    backgroundColor: colors.scrimSoft,
    borderColor: colors.glassBorder,
    borderRadius: shape.circleRadius,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 0,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  sideDockSpacer: {
    height: 44,
    width: 44,
  },
  shutterButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: 32,
    flexDirection: 'row',
    gap: 10,
    height: 64,
    justifyContent: 'center',
    minWidth: 152,
    paddingHorizontal: 22,
    position: 'relative',
  },
  shutterButtonRecording: {
    backgroundColor: colors.textPrimary,
  },
  shutterButtonDisabled: {
    opacity: 0.55,
  },
  shutterCountdownRing: {
    borderColor: colors.textPrimary,
    borderRadius: 39,
    borderWidth: 2,
    bottom: -7,
    left: -7,
    position: 'absolute',
    right: -7,
    top: -7,
  },
  shutterCountdownRingRecording: {
    borderColor: colors.recording,
  },
  shutterInner: {
    backgroundColor: colors.recording,
    borderRadius: shape.circleRadius,
    height: 18,
    width: 18,
  },
  shutterInnerRecording: {
    backgroundColor: colors.recording,
    borderRadius: 7,
    height: 18,
    width: 18,
  },
  shutterText: {
    ...typography.headline,
    color: colors.backgroundMedia,
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    ...typography.footnote,
    backgroundColor: colors.scrimStrong,
    borderRadius: shape.pillRadius,
    color: colors.destructive,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.96 }],
  },
  sheetScrim: {
    backgroundColor: colors.scrimSoft,
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPanel: {
    marginHorizontal: 10,
    maxHeight: '76%',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  sheetGrip: {
    alignSelf: 'center',
    backgroundColor: colors.glassBorderStrong,
    borderRadius: shape.buttonRadius,
    height: 5,
    width: 56,
  },
  sheetHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 16,
  },
  sheetTitle: {
    ...typography.title2,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  sheetCloseButton: {
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderRadius: shape.buttonRadius,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  sheetCloseText: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  sheetContent: {
    gap: 18,
    paddingTop: 18,
    paddingBottom: 12,
  },
  sheetPreviewRow: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  sheetPreviewTitle: {
    ...typography.headline,
    color: colors.textPrimary,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  sheetPreviewBody: {
    ...typography.footnote,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  metaLabel: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  metaValue: {
    ...typography.footnote,
    color: colors.textSecondary,
    textAlign: 'right',
  },
  sheetActionRow: {
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  sheetActionButton: {
    flex: 1,
  },
});
