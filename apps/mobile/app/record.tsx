import { useEffect, useRef, useState } from 'react';

import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
} from 'expo-camera';
import * as Device from 'expo-device';
import { Link, type Href, useRouter } from 'expo-router';
import {
  ImageBackground,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../src/components/app-button';
import { AppHeader } from '../src/components/app-header';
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
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const configQuery = useRuntimeConfig(true);
  const config = configQuery.data;
  const maxDurationSeconds = Math.min(
    config?.recording.maxDurationSeconds ?? RECORDING_CAP_SECONDS,
    RECORDING_CAP_SECONDS,
  );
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
  const viewfinderSize = Math.min(
    Math.max(windowWidth - 116, 246),
    332,
    Math.max(windowHeight * 0.36, 260),
  );
  const viewfinderShellSize = viewfinderSize + 28;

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
      <View style={styles.backgroundOrbPrimary} />
      <View style={styles.backgroundOrbSecondary} />
      <AppHeader
        leadingAccessibilityLabel="Close"
        leadingIcon="close"
        leadingTestID="record.close"
        mode="toolbar"
        onBack={() => router.replace('/')}
        title="Record"
        trailing={
          lastUploadId ? (
            <Link
              href={
                {
                  pathname: '/upload/[id]',
                  params: { id: lastUploadId },
                } as unknown as Href
              }
              style={styles.topLink}
            >
              Latest
            </Link>
          ) : null
        }
      />
      <ScrollView
        bounces={false}
        contentContainerStyle={[
          styles.content,
          { minHeight: Math.max(windowHeight - 72, 680) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[styles.timerPill, isRecording && styles.timerPillRecording]}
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
          style={[
            styles.viewfinderStage,
            { minHeight: Math.max(viewfinderShellSize, 318) },
          ]}
        >
          <View style={styles.viewfinderWrap}>
            <View
              style={[
                styles.viewfinderShell,
                { height: viewfinderShellSize, width: viewfinderShellSize },
              ]}
            >
              <View
                style={[
                  styles.viewfinderRing,
                  {
                    borderRadius: (viewfinderSize + 20) / 2,
                    height: viewfinderSize + 20,
                    width: viewfinderSize + 20,
                  },
                ]}
              />
              <View
                style={[
                  styles.viewfinderProgressRing,
                  isRecording && styles.viewfinderProgressRingRecording,
                  {
                    borderRadius: (viewfinderSize + 10) / 2,
                    height: viewfinderSize + 10,
                    width: viewfinderSize + 10,
                  },
                  { opacity: Math.max(recordProgress, 0.18) },
                ]}
              />
              <View
                style={[
                  styles.viewfinderClip,
                  { height: viewfinderSize, width: viewfinderSize },
                ]}
              >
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
                    style={styles.camera}
                    videoQuality="720p"
                  />
                ) : (
                  <ImageBackground
                    source={{ uri: RECORD_PREVIEW_IMAGE }}
                    style={styles.placeholderPreview}
                  >
                    <View
                      style={[
                        styles.placeholderTextureA,
                        styles.nonInteractive,
                      ]}
                    />
                    <View
                      style={[
                        styles.placeholderTextureB,
                        styles.nonInteractive,
                      ]}
                    />
                    <View
                      style={[
                        styles.placeholderTextureC,
                        styles.nonInteractive,
                      ]}
                    />
                    {!permissionsReady ? (
                      <View style={styles.placeholderCenter}>
                        <Text style={styles.placeholderLabel}>
                          Enable camera
                        </Text>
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
              </View>
            </View>
          </View>

          <View style={styles.toolsRow}>
            <Pressable
              accessibilityHint="Switches between the front and back cameras."
              accessibilityLabel="Flip camera"
              accessibilityRole="button"
              onPress={() =>
                setFacing((current) => (current === 'back' ? 'front' : 'back'))
              }
              style={styles.toolButton}
              testID="record.flip-camera"
            >
              <Icon name="cameraswitch" size={23} />
            </Pressable>
            <Pressable
              accessibilityHint="Toggles the rear camera torch."
              accessibilityLabel={
                torchEnabled ? 'Turn flash off' : 'Turn flash on'
              }
              accessibilityRole="button"
              disabled={!permissionsReady || isRecording}
              onPress={toggleTorch}
              style={[
                styles.toolButton,
                torchEnabled && styles.toolButtonActive,
                (!permissionsReady || isRecording) && styles.toolButtonDisabled,
              ]}
              testID="record.toggle-flash"
            >
              <Icon
                color={torchEnabled ? colors.background : colors.textPrimary}
                name="bolt"
                size={23}
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.dockRow}>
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
              style={[
                styles.shutterInner,
                isRecording && styles.shutterInnerRecording,
              ]}
            />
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
      </ScrollView>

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
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 24,
  },
  backgroundOrbPrimary: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#050506',
  },
  backgroundOrbSecondary: {
    display: 'none',
    position: 'absolute',
    top: 74,
    left: '50%',
    marginLeft: -155,
    height: 310,
    width: 310,
    borderRadius: shape.circleRadius,
    backgroundColor: 'rgba(255,255,255,0.035)',
  },
  topRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
    zIndex: 20,
  },
  topCopy: {
    flex: 1,
    gap: 5,
    opacity: 0,
  },
  topEyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  topTitle: {
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: '600',
  },
  topSpacer: {
    width: 42,
  },
  topLink: {
    ...typography.footnote,
    borderRadius: shape.buttonRadius,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255,255,255,0.03)',
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlign: 'center',
    fontWeight: '600',
    minWidth: 42,
  },
  iconButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  iconButtonText: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '600',
  },
  timerPill: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.glassNav,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    zIndex: 25,
  },
  timerPillRecording: {
    backgroundColor: colors.surface2,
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
    color: colors.textPrimary,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  timerMuted: {
    color: colors.textSecondary,
  },
  viewfinderStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    position: 'relative',
    width: '100%',
    zIndex: 5,
  },
  viewfinderWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 318,
    zIndex: 5,
  },
  viewfinderShell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewfinderRing: {
    borderColor: 'rgba(255,255,255,0.24)',
    borderWidth: 1,
    position: 'absolute',
  },
  viewfinderProgressRing: {
    borderColor: 'rgba(255,255,255,0.72)',
    borderWidth: 2,
    position: 'absolute',
  },
  viewfinderProgressRingRecording: {
    borderColor: colors.recording,
  },
  viewfinderClip: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.circleRadius,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { height: 30, width: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 42,
  },
  camera: {
    height: '100%',
    width: '100%',
  },
  placeholderPreview: {
    alignItems: 'center',
    backgroundColor: '#151719',
    flex: 1,
    justifyContent: 'center',
  },
  placeholderTextureA: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 120,
    height: 240,
    left: -48,
    top: 20,
    width: 240,
  },
  placeholderTextureB: {
    position: 'absolute',
    backgroundColor: 'rgba(155,176,171,0.18)',
    borderRadius: 160,
    bottom: -56,
    height: 280,
    right: -42,
    width: 280,
  },
  placeholderTextureC: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.06)',
    height: 420,
    left: 128,
    top: -42,
    transform: [{ rotate: '18deg' }],
    width: 88,
  },
  placeholderCenter: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 32,
  },
  placeholderLabel: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  placeholderBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  placeholderButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 42,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  placeholderButtonText: {
    color: colors.background,
    fontSize: 13,
    fontWeight: '700',
  },
  nonInteractive: {
    pointerEvents: 'none',
  },
  previewOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  toolsRow: {
    flexDirection: 'column',
    gap: 12,
    position: 'absolute',
    right: 0,
    top: '50%',
    marginTop: -50,
    zIndex: 30,
  },
  toolButton: {
    alignItems: 'center',
    backgroundColor: colors.glassNav,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderRadius: shape.circleRadius,
    height: 44,
    justifyContent: 'center',
    minWidth: 44,
    width: 44,
  },
  toolButtonActive: {
    backgroundColor: colors.textPrimary,
    borderColor: colors.textPrimary,
  },
  toolButtonDisabled: {
    opacity: 0.45,
  },
  dockRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    marginTop: 14,
    zIndex: 20,
  },
  sideDockButton: {
    alignItems: 'center',
    backgroundColor: colors.glassNav,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderRadius: shape.circleRadius,
    flex: 0,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  sideDockSpacer: {
    height: 52,
    width: 52,
  },
  sideDockLabel: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  shutterButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: colors.textPrimary,
    borderWidth: 3,
    borderRadius: shape.circleRadius,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  shutterButtonRecording: {
    backgroundColor: 'transparent',
    borderColor: colors.textPrimary,
  },
  shutterButtonDisabled: {
    opacity: 0.55,
  },
  shutterInner: {
    backgroundColor: colors.textPrimary,
    borderRadius: shape.circleRadius,
    height: 60,
    width: 60,
  },
  shutterInnerRecording: {
    backgroundColor: colors.recording,
    borderRadius: 7,
    height: 28,
    width: 28,
  },
  statusStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    display: 'none',
  },
  statusChip: {
    borderRadius: shape.buttonRadius,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  statusChipLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  infoCard: {
    backgroundColor: colors.surface1,
    borderRadius: 24,
    gap: 12,
    padding: 18,
    display: 'none',
  },
  infoTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  infoBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  monoText: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 20,
  },
  inlineActionRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flex: 1,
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
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flex: 1,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
    lineHeight: 20,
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
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  sheetCloseText: {
    color: colors.textPrimary,
    fontSize: 14,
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
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  metaValue: {
    color: colors.textSecondary,
    fontSize: 13,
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
