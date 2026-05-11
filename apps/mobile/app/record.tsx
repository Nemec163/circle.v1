import { useEffect, useMemo, useRef, useState } from 'react';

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
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { Icon } from '../src/components/mobile-chrome';
import { useCreateUploadIntent } from '../src/hooks/use-create-upload-intent';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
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

type FilterPresetKey = 'none' | 'warm' | 'mono' | 'vivid' | 'film';

const FILTER_PRESETS: Array<{ key: FilterPresetKey; label: string }> = [
  { key: 'none', label: 'Original' },
  { key: 'warm', label: 'Golden' },
  { key: 'mono', label: 'Mono' },
  { key: 'vivid', label: 'Vivid' },
  { key: 'film', label: 'Film' },
];

const DURATION_PRESETS = [10, 15, 30] as const;
const RECORD_PREVIEW_IMAGE =
  'https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=900&auto=format&fit=crop';

export default function RecordScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView | null>(null);
  const countdownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const recordingStartedAtRef = useRef<number | null>(null);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const configQuery = useRuntimeConfig(true);
  const config = configQuery.data;
  const maxDurationSeconds = config?.recording.maxDurationSeconds ?? 30;
  const defaultCountdownSeconds = config?.recording.countdownSeconds ?? 3;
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
  const [countdownSeconds, setCountdownSeconds] = useState(
    defaultCountdownSeconds,
  );
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordingState, setRecordingState] = useState<
    'idle' | 'recording' | 'stopping'
  >('idle');
  const recordingStateRef = useRef(recordingState);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [composeOpen, setComposeOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [lookNote, setLookNote] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<FilterPresetKey>('none');
  const durationOptions = useMemo(
    () => buildDurationOptions(maxDurationSeconds),
    [maxDurationSeconds],
  );
  const [selectedDuration, setSelectedDuration] = useState(
    getPreferredDuration(durationOptions, maxDurationSeconds),
  );
  const isRecording = recordingState !== 'idle';
  const isCountingDown = countdownRemaining > 0;
  const canShowCamera = permissionsReady && cameraAvailable !== false;
  const effectiveDurationSeconds = Math.min(
    selectedDuration,
    maxDurationSeconds,
  );
  const recordProgress = Math.min(
    elapsedMs / Math.max(effectiveDurationSeconds * 1000, 1),
    1,
  );
  const timeLabel = formatRecordClock(elapsedMs, effectiveDurationSeconds);
  const viewfinderSize = Math.min(
    Math.max(windowWidth - 72, 248),
    360,
    Math.max(windowHeight * 0.38, 260),
  );
  const viewfinderShellSize = viewfinderSize + 28;

  useEffect(() => {
    setCountdownSeconds((current) =>
      current === 0 ? 0 : Math.min(current, defaultCountdownSeconds || 3),
    );
  }, [defaultCountdownSeconds]);

  useEffect(() => {
    setSelectedDuration((current) => {
      if (durationOptions.includes(current)) {
        return current;
      }

      return getPreferredDuration(durationOptions, maxDurationSeconds);
    });
  }, [durationOptions, maxDurationSeconds]);

  useEffect(() => {
    if (!recordingDraft && composeOpen) {
      setComposeOpen(false);
    }
  }, [composeOpen, recordingDraft]);

  useEffect(() => {
    recordingStateRef.current = recordingState;
  }, [recordingState]);

  useEffect(() => {
    return () => {
      if (countdownTimeoutRef.current) {
        clearTimeout(countdownTimeoutRef.current);
      }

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
      recordingStartedAtRef.current = null;
      return;
    }

    const startedAt = Date.now();
    recordingStartedAtRef.current = startedAt;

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
    <SafeAreaView style={styles.safeArea} testID="screen.record">
      <View style={styles.backgroundOrbPrimary} />
      <View style={styles.backgroundOrbSecondary} />
      <ScrollView
        bounces={false}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <Pressable
            accessibilityHint="Returns to the feed."
            accessibilityLabel="Close record screen"
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={styles.iconButton}
            testID="record.close"
          >
            <Icon name="close" size={26} />
          </Pressable>
          <View style={styles.topCopy}>
            <Text style={styles.topEyebrow}>Record</Text>
            <Text style={styles.topTitle}>Capture a new circle</Text>
          </View>
          {lastUploadId ? (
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
          ) : (
            <View style={styles.topSpacer} />
          )}
        </View>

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
              {canShowCamera ? (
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
                  responsiveOrientationWhenOrientationLocked
                  style={styles.camera}
                  videoQuality="720p"
                />
              ) : (
                <ImageBackground
                  source={{ uri: RECORD_PREVIEW_IMAGE }}
                  style={styles.placeholderPreview}
                >
                  <View
                    style={[styles.placeholderTextureA, styles.nonInteractive]}
                  />
                  <View
                    style={[styles.placeholderTextureB, styles.nonInteractive]}
                  />
                  <View
                    style={[styles.placeholderTextureC, styles.nonInteractive]}
                  />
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
              <View
                style={[
                  styles.previewOverlay,
                  selectedPreset !== 'none' && styles.previewOverlayActive,
                  styles.nonInteractive,
                ]}
              />
              {selectedPreset !== 'none' ? (
                <View style={styles.previewPresetBadge}>
                  <Text style={styles.previewPresetText}>
                    {FILTER_PRESETS.find(
                      (preset) => preset.key === selectedPreset,
                    )?.label ?? 'Preset'}
                  </Text>
                </View>
              ) : null}
              {isCountingDown ? (
                <View style={[styles.countdownOverlay, styles.nonInteractive]}>
                  <Text style={styles.countdownText}>{countdownRemaining}</Text>
                </View>
              ) : null}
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
          <Pressable
            accessibilityHint="Cycles the recording countdown timer."
            accessibilityLabel={`Recording timer ${
              countdownSeconds === 0 ? 'off' : `${countdownSeconds} seconds`
            }`}
            accessibilityRole="button"
            disabled={isRecording}
            onPress={cycleCountdown}
            style={[
              styles.toolButton,
              countdownSeconds > 0 && styles.toolButtonActive,
              isRecording && styles.toolButtonDisabled,
            ]}
            testID="record.toggle-timer"
          >
            <Icon
              color={
                countdownSeconds > 0 ? colors.background : colors.textPrimary
              }
              name="timer"
              size={21}
            />
            <Text
              style={[
                styles.toolBadgeText,
                countdownSeconds > 0 && styles.toolBadgeTextActive,
              ]}
            >
              {countdownSeconds === 0 ? 'off' : countdownSeconds}
            </Text>
          </Pressable>
          <Pressable
            accessibilityHint="Opens the compose sheet for caption and local look notes."
            accessibilityLabel="Open compose sheet"
            accessibilityRole="button"
            disabled={!recordingDraft}
            onPress={() => setComposeOpen(true)}
            style={[
              styles.toolButton,
              !recordingDraft && styles.toolButtonDisabled,
            ]}
            testID="record.open-compose"
          >
            <Icon name="auto_fix_high" size={23} />
          </Pressable>
        </View>

        {!isRecording ? (
          <View style={styles.durationRow}>
            {durationOptions.map((option) => (
              <Pressable
                accessibilityHint={`Sets the recording cap to ${option} seconds.`}
                accessibilityLabel={`${option} second recording`}
                accessibilityRole="button"
                key={option}
                onPress={() => setSelectedDuration(option)}
                style={[
                  styles.durationChip,
                  selectedDuration === option && styles.durationChipActive,
                ]}
                testID={`record.duration.${option}`}
              >
                <Text
                  style={[
                    styles.durationChipText,
                    selectedDuration === option &&
                      styles.durationChipTextActive,
                  ]}
                >
                  {option}s
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.dockRow}>
          <Pressable
            accessibilityHint="Opens your upload recovery list."
            accessibilityLabel="Open uploads"
            accessibilityRole="button"
            onPress={() => router.push('/uploads')}
            style={styles.sideDockButton}
            testID="record.open-uploads"
          >
            <Icon name="photo_library" size={22} />
          </Pressable>
          <Pressable
            accessibilityHint={
              isRecording
                ? 'Stops the current recording and saves the local draft.'
                : 'Starts recording a short local draft.'
            }
            accessibilityLabel={
              isRecording
                ? recordingState === 'stopping'
                  ? 'Finishing recording'
                  : 'Stop recording'
                : cameraReady
                  ? 'Start recording'
                  : 'Preparing camera'
            }
            accessibilityRole="button"
            disabled={
              isCountingDown ||
              recordingState === 'stopping' ||
              (!isRecording && permissionsReady && !cameraReady)
            }
            onPress={() => {
              if (isRecording) {
                stopRecording();
                return;
              }

              void beginRecording();
            }}
            style={[
              styles.shutterButton,
              isRecording && styles.shutterButtonRecording,
              isCountingDown && styles.shutterButtonCountdown,
              (recordingState === 'stopping' ||
                isCountingDown ||
                (!isRecording && permissionsReady && !cameraReady)) &&
                styles.shutterButtonDisabled,
            ]}
            testID="record.shutter"
          >
            <View
              style={[
                styles.shutterInner,
                isRecording && styles.shutterInnerRecording,
                isCountingDown && styles.shutterInnerCountdown,
              ]}
            />
          </Pressable>
          <Pressable
            accessibilityHint="Opens the compose sheet for the saved local draft."
            accessibilityLabel="Open draft details"
            accessibilityRole="button"
            disabled={!recordingDraft}
            onPress={() => setComposeOpen(true)}
            style={[
              styles.sideDockButton,
              !recordingDraft && styles.sideDockButtonDisabled,
            ]}
            testID="record.open-draft"
          >
            <Icon name={recordingDraft ? 'edit' : 'tune'} size={22} />
          </Pressable>
        </View>

        <View style={styles.statusStrip}>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipLabel}>
              {permissionsReady ? 'Camera ready' : 'Permissions required'}
            </Text>
          </View>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipLabel}>
              {recordingDraft ? 'Draft saved' : 'No draft yet'}
            </Text>
          </View>
          <View style={styles.statusChip}>
            <Text style={styles.statusChipLabel}>Upload status opens next</Text>
          </View>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Device capture</Text>
          <Text style={styles.infoBody}>
            Max {maxDurationSeconds}s. Countdown {countdownSeconds}
            s. Your recording stays on this device until you publish it.
          </Text>
          <Text style={styles.infoBody}>
            {getPermissionRequirementCopy(permissionState)}
          </Text>
          {!permissionsReady ? (
            <Pressable
              accessibilityHint="Requests camera and microphone permissions only when you intentionally start recording."
              accessibilityLabel="Enable camera and microphone"
              accessibilityRole="button"
              onPress={() => void requestRecordPermissions()}
              style={styles.primaryButton}
              testID="record.enable-permissions.fallback"
            >
              <Text style={styles.primaryButtonText}>
                Enable camera and mic
              </Text>
            </Pressable>
          ) : null}
          {permissionsReady && cameraAvailable === false ? (
            <Text style={styles.errorText}>
              {recordError ??
                getCameraUnavailableMessage(Platform.OS, Device.isDevice)}
            </Text>
          ) : null}
          {recordError && !(permissionsReady && cameraAvailable === false) ? (
            <Text style={styles.errorText}>{recordError}</Text>
          ) : null}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Draft recovery</Text>
          {recordingDraft ? (
            <>
              <Text style={styles.infoBody}>
                Local draft saved. Add a caption or publish now to create the
                upload slot.
              </Text>
              <Text style={styles.monoText}>
                {getDraftUriLabel(recordingDraft.uri)}
              </Text>
              <View style={styles.inlineActionRow}>
                <Pressable
                  accessibilityHint="Opens the compose sheet for caption and local metadata."
                  accessibilityLabel="Open compose sheet"
                  accessibilityRole="button"
                  onPress={() => setComposeOpen(true)}
                  style={styles.secondaryButton}
                  testID="record.compose-draft"
                >
                  <Text style={styles.secondaryButtonText}>Compose</Text>
                </Pressable>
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
                    createUploadIntent.isPending &&
                      styles.primaryButtonDisabled,
                  ]}
                  testID="record.create-upload-slot"
                >
                  <Text style={styles.primaryButtonText}>
                    {createUploadIntent.isPending
                      ? 'Preparing...'
                      : 'Create upload slot'}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={styles.infoBody}>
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
        </View>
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
          <View style={styles.sheetPanel}>
            <View style={styles.sheetGrip} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>New circle</Text>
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
              <View style={styles.sheetPreviewRow}>
                <View style={styles.sheetPreviewCircle}>
                  <Text style={styles.sheetPreviewTitle}>New circle</Text>
                  <Text style={styles.sheetPreviewBody}>
                    {recordingDraft
                      ? getDraftUriLabel(recordingDraft.uri)
                      : 'No draft yet'}
                  </Text>
                </View>
                <View style={styles.sheetCaptionBlock}>
                  <Text style={styles.sheetLabel}>Caption</Text>
                  <TextInput
                    maxLength={140}
                    multiline
                    onChangeText={setCaption}
                    placeholder="Say something about this moment..."
                    placeholderTextColor={colors.textSecondary}
                    style={styles.captionInput}
                    value={caption}
                  />
                  <Text style={styles.characterCount}>
                    {caption.length}/140
                  </Text>
                </View>
              </View>

              <View style={styles.lookCard}>
                <Text style={styles.sheetLabel}>Look preset</Text>
                <Text style={styles.sheetBody}>
                  Filter notes stay local in this MVP port. Upload readiness and
                  moderation still come from the real backend flow.
                </Text>
                <TextInput
                  onChangeText={setLookNote}
                  placeholder="Optional note for this look"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.promptInput}
                  value={lookNote}
                />
                <View style={styles.presetGrid}>
                  {FILTER_PRESETS.map((preset) => (
                    <Pressable
                      accessibilityHint={`Sets the local ${preset.label} preview preset.`}
                      accessibilityLabel={`${preset.label} preset`}
                      accessibilityRole="button"
                      key={preset.key}
                      onPress={() => setSelectedPreset(preset.key)}
                      style={[
                        styles.presetChip,
                        selectedPreset === preset.key &&
                          styles.presetChipActive,
                      ]}
                      testID={`record.preset.${preset.key}`}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          selectedPreset === preset.key &&
                            styles.presetChipTextActive,
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.metaList}>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Who can see</Text>
                  <Text style={styles.metaValue}>
                    Review decides public visibility
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Add location</Text>
                  <Text style={styles.metaValue}>Off for MVP</Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Duration</Text>
                  <Text style={styles.metaValue}>
                    {effectiveDurationSeconds}s
                  </Text>
                </View>
              </View>

              <View style={styles.sheetActionRow}>
                <Pressable
                  accessibilityLabel="Discard draft"
                  accessibilityRole="button"
                  onPress={() => {
                    discardRecordingDraft();
                    setComposeOpen(false);
                    setCaption('');
                    setLookNote('');
                    setSelectedPreset('none');
                  }}
                  style={styles.secondaryButton}
                  testID="record.discard-draft"
                >
                  <Text style={styles.secondaryButtonText}>Discard</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Create upload slot"
                  accessibilityRole="button"
                  disabled={!recordingDraft || createUploadIntent.isPending}
                  onPress={() => {
                    void prepareUploadSlot();
                  }}
                  style={[
                    styles.primaryButton,
                    (!recordingDraft || createUploadIntent.isPending) &&
                      styles.primaryButtonDisabled,
                  ]}
                  testID="record.sheet-create-upload-slot"
                >
                  <Text style={styles.primaryButtonText}>
                    {createUploadIntent.isPending
                      ? 'Preparing...'
                      : 'Create upload slot'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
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

    if (!cameraRef.current || recordingState !== 'idle') {
      return;
    }

    discardRecordingDraft();
    setComposeOpen(false);
    setCaption('');
    setLookNote('');
    setSelectedPreset('none');
    setElapsedMs(0);
    setRecordError(null);
    setRecordingState('recording');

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
      setRecordingState('idle');
    }
  }

  async function beginRecording() {
    if (permissionState !== 'ready') {
      await requestRecordPermissions();
      return;
    }

    if (countdownSeconds <= 0) {
      await startRecording();
      return;
    }

    if (isCountingDown || recordingState !== 'idle') {
      return;
    }

    setRecordError(null);
    setElapsedMs(0);
    runCountdown(countdownSeconds);
  }

  function runCountdown(remaining: number) {
    setCountdownRemaining(remaining);

    if (remaining <= 0) {
      countdownTimeoutRef.current = null;
      void startRecording();
      return;
    }

    countdownTimeoutRef.current = setTimeout(() => {
      runCountdown(remaining - 1);
    }, 1000);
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

  function cycleCountdown() {
    setCountdownSeconds((current) => {
      if (current === 0) {
        return defaultCountdownSeconds || 3;
      }

      if (current <= 3) {
        return 10;
      }

      return 0;
    });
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
}

function buildDurationOptions(maxDurationSeconds: number) {
  const filtered: number[] = DURATION_PRESETS.filter(
    (option) => option <= maxDurationSeconds,
  );

  if (filtered.length === 0) {
    return [maxDurationSeconds];
  }

  if (!filtered.includes(maxDurationSeconds)) {
    return [...filtered, maxDurationSeconds].sort(
      (left, right) => left - right,
    );
  }

  return filtered;
}

function getPreferredDuration(
  durationOptions: number[],
  maxDurationSeconds: number,
) {
  if (durationOptions.includes(15)) {
    return 15;
  }

  return durationOptions[0] ?? maxDurationSeconds;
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

function getDraftUriLabel(uri: string) {
  const segments = uri.split('/');
  return segments[segments.length - 1] ?? uri;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    minHeight: 760,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 20,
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
    paddingHorizontal: 14,
    paddingVertical: 8,
    position: 'absolute',
    top: 18,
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
  viewfinderWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 46,
    minHeight: 376,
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
  previewOverlayActive: {
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  previewPresetBadge: {
    backgroundColor: 'rgba(12,12,14,0.82)',
    borderRadius: shape.buttonRadius,
    bottom: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    position: 'absolute',
    right: 18,
  },
  previewPresetText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  countdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.32)',
    justifyContent: 'center',
  },
  countdownText: {
    color: colors.textPrimary,
    fontSize: 72,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  toolsRow: {
    flexDirection: 'column',
    gap: 12,
    position: 'absolute',
    right: 10,
    top: 210,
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
  toolBadgeText: {
    bottom: 4,
    color: colors.textPrimary,
    fontSize: 8,
    fontWeight: '700',
    position: 'absolute',
    textTransform: 'uppercase',
  },
  toolBadgeTextActive: {
    color: colors.background,
  },
  durationRow: {
    flexDirection: 'row',
    gap: 2,
    justifyContent: 'center',
    alignSelf: 'center',
    backgroundColor: colors.glassChip,
    borderRadius: shape.buttonRadius,
    marginTop: 10,
    padding: 4,
    zIndex: 20,
  },
  durationChip: {
    backgroundColor: 'transparent',
    borderRadius: shape.buttonRadius,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  durationChipActive: {
    backgroundColor: colors.textPrimary,
  },
  durationChipText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  durationChipTextActive: {
    color: colors.background,
  },
  dockRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    marginTop: 18,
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
  sideDockButtonDisabled: {
    opacity: 0.45,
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
  shutterButtonCountdown: {
    borderColor: colors.textSecondary,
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
  shutterInnerCountdown: {
    opacity: 0.72,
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
    backgroundColor: 'rgba(0,0,0,0.6)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPanel: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '86%',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },
  sheetGrip: {
    alignSelf: 'center',
    backgroundColor: colors.surface2,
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
    color: colors.textPrimary,
    fontSize: 24,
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
    gap: 16,
  },
  sheetPreviewCircle: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.surface1,
    borderColor: colors.textPrimary,
    borderRadius: shape.circleRadius,
    borderWidth: 1,
    height: 168,
    justifyContent: 'center',
    paddingHorizontal: 20,
    width: 168,
  },
  sheetPreviewTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  sheetPreviewBody: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  sheetCaptionBlock: {
    gap: 8,
  },
  sheetLabel: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  captionInput: {
    backgroundColor: colors.surface1,
    borderRadius: shape.cardRadius,
    color: colors.textPrimary,
    fontSize: 15,
    lineHeight: 22,
    minHeight: 112,
    paddingHorizontal: 14,
    paddingVertical: 14,
    textAlignVertical: 'top',
  },
  characterCount: {
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'right',
  },
  lookCard: {
    backgroundColor: colors.surface1,
    borderRadius: shape.cardRadius,
    gap: 12,
    padding: 16,
  },
  sheetBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  promptInput: {
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    color: colors.textPrimary,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  presetChip: {
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  presetChipActive: {
    backgroundColor: colors.textPrimary,
  },
  presetChipText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  presetChipTextActive: {
    color: colors.background,
  },
  metaList: {
    backgroundColor: colors.surface1,
    borderRadius: shape.cardRadius,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  metaRow: {
    alignItems: 'center',
    borderBottomColor: colors.surface2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 14,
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
});
