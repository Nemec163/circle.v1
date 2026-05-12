import { useEffect, useRef, useState } from 'react';

import * as Network from 'expo-network';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AppState,
  type AppStateStatus,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { Icon, TopNav } from '../../src/components/mobile-chrome';
import { useCreateUploadIntent } from '../../src/hooks/use-create-upload-intent';
import { useRuntimeConfig } from '../../src/hooks/use-runtime-config';
import { useUploadStatus } from '../../src/hooks/use-upload-status';
import { mobileApiClient } from '../../src/lib/circle-api-client';
import { uploadRecordingDraft } from '../../src/lib/direct-upload';
import { linkRecordingDraftToUpload } from '../../src/lib/recording-draft';
import { getUploadDetailState } from '../../src/lib/upload-detail-state';
import { getUploadJourneyState } from '../../src/lib/upload-journey-state';
import { canRefreshUploadGrant } from '../../src/lib/upload-retry';
import {
  getUploadModerationLabel,
  getUploadStatusTone,
} from '../../src/lib/upload-status-ui';
import { buildUploadIntentRequestWithPreflight } from '../../src/lib/upload-preflight';
import { recordingDraftStorage } from '../../src/lib/recording-draft-storage';
import { useMobileShellStore } from '../../src/store/mobile-shell-store';

const RING_SIZE = 200;

export default function UploadDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const queryClient = useQueryClient();
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const autoUploadStartedForIdRef = useRef<string | null>(null);
  const configQuery = useRuntimeConfig(true);
  const createUploadIntent = useCreateUploadIntent();
  const uploadQuery = useUploadStatus(id);
  const uploadStatus = uploadQuery.data;
  const isShowingLocalRecovery = uploadQuery.isError && Boolean(uploadStatus);
  const linkedDraft = useMobileShellStore((state) =>
    state.recordingDraft?.linkedUploadId === id ? state.recordingDraft : null,
  );
  const persistedUpload = useMobileShellStore((state) =>
    state.uploadRecovery.find((upload) => upload.uploadId === id),
  );
  const clearRecordingDraft = useMobileShellStore(
    (state) => state.clearRecordingDraft,
  );
  const [uploadProgress, setUploadProgress] = useState(0);
  const [refreshUploadError, setRefreshUploadError] = useState<string | null>(
    null,
  );
  const [isRefreshingUploadSlot, setIsRefreshingUploadSlot] = useState(false);
  const hasLinkedDraft = Boolean(linkedDraft);
  const hasExpiredUploadTarget = uploadDraftExpired(persistedUpload?.expiresAt);
  const canRefreshExpiredUpload = canRefreshUploadGrant({
    failureCode: uploadStatus?.failureCode,
    hasExpiredUploadTarget,
    hasLinkedDraft,
  });
  const uploadDraft = useMutation({
    mutationFn: async () => {
      if (!id || !persistedUpload || !linkedDraft) {
        throw new Error(
          'Record a draft first, then publish it from this screen.',
        );
      }

      await uploadRecordingDraft({
        draft: linkedDraft,
        expiresAt: persistedUpload.expiresAt,
        onProgress: setUploadProgress,
        uploadUrl: persistedUpload.uploadUrl,
      });

      clearRecordingDraft();
      await recordingDraftStorage.clearDraft();

      try {
        await mobileApiClient.markUploadClientComplete(id);
        return { hintAccepted: true as const };
      } catch {
        return { hintAccepted: false as const };
      }
    },
    onError: () => {
      setUploadProgress(0);
    },
    onSuccess: async () => {
      setUploadProgress(1);
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['upload-status', id] });
    },
  });
  const isUploading = uploadDraft.isPending;
  const uploadProgressPercent = Math.max(1, Math.round(uploadProgress * 100));
  const detailState = getUploadDetailState({
    failureMessage: uploadStatus?.failureMessage,
    hasLinkedDraft,
    hasUploadTarget: Boolean(persistedUpload?.uploadUrl),
    isErrorWithoutStatus: uploadQuery.isError && !uploadStatus,
    isLoadingWithoutStatus: uploadQuery.isLoading && !uploadStatus,
    isUploading,
    moderationStatus: uploadStatus?.moderationStatus,
    progressPercent: uploadProgressPercent,
    status: uploadStatus?.status,
  });
  const canSendCurrentUploadTarget =
    detailState.showUploadButton && !hasExpiredUploadTarget;
  const journeyState = getUploadJourneyState({
    detailCopy: detailState.copy,
    failureMessage: uploadStatus?.failureMessage,
    isErrorWithoutStatus: uploadQuery.isError && !uploadStatus,
    isLoadingWithoutStatus: uploadQuery.isLoading && !uploadStatus,
    isUploading,
    moderationStatus: uploadStatus?.moderationStatus,
    progressPercent: uploadProgressPercent,
    status: uploadStatus?.status,
  });
  const isPublished = uploadStatus?.moderationStatus === 'published';
  const statusTone = getUploadStatusTone(
    uploadStatus?.status,
    uploadStatus?.moderationStatus,
  );
  const isErrorTone = statusTone === 'danger' || uploadDraft.isError;

  useEffect(() => {
    if (
      !id ||
      !canSendCurrentUploadTarget ||
      !persistedUpload?.uploadUrl ||
      !linkedDraft ||
      uploadDraft.isPending
    ) {
      return;
    }

    if (autoUploadStartedForIdRef.current === id) {
      return;
    }

    autoUploadStartedForIdRef.current = id;
    uploadDraft.mutate();
  }, [
    canSendCurrentUploadTarget,
    id,
    linkedDraft,
    persistedUpload?.uploadUrl,
    uploadDraft,
    uploadDraft.isPending,
  ]);

  useEffect(() => {
    if (!uploadDraft.isError || !canSendCurrentUploadTarget) {
      return;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const becameActive =
        appStateRef.current.match(/inactive|background/) &&
        nextState === 'active';

      appStateRef.current = nextState;

      if (!becameActive || uploadDraft.isPending) {
        return;
      }

      void Network.getNetworkStateAsync().then((networkState) => {
        const hasConnectivity =
          networkState.isConnected &&
          networkState.isInternetReachable !== false;

        if (hasConnectivity) {
          uploadDraft.mutate();
        }
      });
    });

    return () => {
      subscription.remove();
    };
  }, [
    canSendCurrentUploadTarget,
    uploadDraft,
    uploadDraft.isError,
    uploadDraft.isPending,
  ]);

  async function createFreshUploadSlot() {
    if (!linkedDraft) {
      return;
    }

    setRefreshUploadError(null);
    setIsRefreshingUploadSlot(true);

    try {
      const requestBody = await buildUploadIntentRequestWithPreflight(
        linkedDraft.uri,
      );

      createUploadIntent.mutate(requestBody, {
        onSuccess: async (uploadIntent) => {
          const nextDraft = linkRecordingDraftToUpload(
            linkedDraft,
            uploadIntent.uploadId,
          );

          await recordingDraftStorage.setDraft(nextDraft);
          useMobileShellStore.getState().setRecordingDraft(nextDraft);
          router.replace({
            pathname: '/upload/[id]',
            params: { id: uploadIntent.uploadId },
          });
        },
        onError: (error) => {
          setIsRefreshingUploadSlot(false);
          setRefreshUploadError(
            error instanceof Error
              ? error.message
              : 'Circle could not create a fresh upload link.',
          );
        },
      });
    } catch (error) {
      setIsRefreshingUploadSlot(false);
      setRefreshUploadError(
        error instanceof Error
          ? error.message
          : 'Circle could not prepare this draft for retry.',
      );
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} testID="screen.upload-detail">
      <View style={styles.backgroundOrbPrimary} />
      <View style={styles.backgroundOrbSecondary} />
      <TopNav
        left={
          <Pressable
            accessibilityHint="Returns to the feed."
            accessibilityLabel="Close upload status"
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={styles.navIconButton}
            testID="upload-detail.close"
          >
            <Icon name="close" size={22} />
          </Pressable>
        }
        right={
          <Link href="/uploads" asChild>
            <Pressable
              accessibilityHint="Opens your upload recovery list."
              accessibilityLabel="My uploads"
              accessibilityRole="button"
              style={styles.navIconButton}
              testID="upload-detail.my-uploads"
            >
              <Icon name="help_outline" size={22} />
            </Pressable>
          </Link>
        }
        title="Upload"
      />
      <ScrollView
        bounces={false}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.topRow, styles.hiddenTopRow]}>
          <Pressable
            accessibilityHint="Returns to the feed."
            accessibilityLabel="Close upload status"
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={styles.iconButton}
            testID="upload-detail.close"
          >
            <Text style={styles.iconButtonText}>x</Text>
          </Pressable>
          <View style={styles.topCopy}>
            <Text style={styles.topEyebrow}>Upload</Text>
            <Text style={styles.topTitle}>Status march</Text>
          </View>
          <Link href="/uploads" asChild>
            <Pressable
              accessibilityHint="Opens your upload recovery list."
              accessibilityLabel="My uploads"
              accessibilityRole="button"
              style={styles.topAction}
              testID="upload-detail.my-uploads"
            >
              <Text style={styles.topActionText}>My uploads</Text>
            </Pressable>
          </Link>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroStatusRow}>
            <View
              style={[
                styles.heroStatusBadge,
                statusTone === 'success' && styles.heroStatusBadgeSuccess,
                isErrorTone && styles.heroStatusBadgeDanger,
              ]}
            >
              <Text
                style={[
                  styles.heroStatusText,
                  statusTone === 'success' && styles.heroStatusTextSuccess,
                  isErrorTone && styles.heroStatusTextDanger,
                ]}
              >
                {detailState.label}
              </Text>
            </View>
            <Text style={styles.heroStatusHint}>
              {uploadStatus
                ? `Updated ${new Date(uploadStatus.updatedAt).toLocaleString()}`
                : 'Waiting for the latest status'}
            </Text>
          </View>

          <View style={styles.ringWrap}>
            <View style={styles.ringTrack} />
            <View
              style={[
                styles.ringProgress,
                isPublished && styles.ringProgressPublished,
                isErrorTone && styles.ringProgressDanger,
                { opacity: Math.max(journeyState.progress, 0.22) },
              ]}
            />

            <View style={styles.thumbCircle}>
              {uploadStatus?.posterUrl ? (
                <Image
                  source={{ uri: uploadStatus.posterUrl }}
                  style={styles.posterImage}
                />
              ) : (
                <View style={styles.thumbFallback}>
                  <Text style={styles.thumbFallbackTitle}>
                    {isUploading
                      ? `${uploadProgressPercent}%`
                      : getCompactStatusLabel(detailState.label)}
                  </Text>
                  <Text style={styles.thumbFallbackBody}>
                    {linkedDraft ? 'Draft linked' : 'Waiting for server truth'}
                  </Text>
                </View>
              )}
            </View>
          </View>

          <Text style={styles.heroTitle}>{detailState.title}</Text>
          <Text style={styles.heroBody}>{detailState.copy}</Text>
          <View style={styles.heroMetaRow}>
            <View style={styles.uploadIdPill}>
              <Text style={styles.uploadIdText}>
                {id ?? 'Missing upload id'}
              </Text>
            </View>
            {linkedDraft ? (
              <View style={styles.heroMetaPill}>
                <Text style={styles.heroMetaPillText}>Local draft linked</Text>
              </View>
            ) : null}
          </View>
          {isShowingLocalRecovery ? (
            <View style={styles.recoveryNote}>
              <Text style={styles.heroNote}>
                Showing the last status saved on this device until the server is
                reachable again.
              </Text>
            </View>
          ) : null}
          {uploadDraft.isSuccess && !uploadDraft.data.hintAccepted ? (
            <View style={styles.recoveryNote}>
              <Text style={styles.heroNote}>
                The draft finished uploading. The final state may lag until the
                server catches up to the webhook.
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.stepCard}>
          {journeyState.steps.map((step) => (
            <View
              key={step.key}
              style={[
                styles.stepRow,
                step.state === 'pending' && styles.stepRowPending,
              ]}
            >
              <View
                style={[
                  styles.stepIndicator,
                  step.state === 'complete' && styles.stepIndicatorComplete,
                  step.state === 'current' && styles.stepIndicatorCurrent,
                  step.state === 'current' &&
                    isErrorTone &&
                    styles.stepIndicatorCurrentDanger,
                ]}
              >
                {step.state === 'complete' ? (
                  <Icon color={colors.background} name="check" size={14} />
                ) : step.state === 'current' ? (
                  <View style={styles.stepIndicatorDot} />
                ) : null}
              </View>
              <View style={styles.stepCopy}>
                <Text
                  style={[
                    styles.stepTitle,
                    step.state === 'pending' && styles.stepTitlePending,
                  ]}
                >
                  {step.label}
                </Text>
                <Text style={styles.stepBody}>{step.sub}</Text>
              </View>
              <Text style={styles.stepDetail}>{step.detail}</Text>
            </View>
          ))}
        </View>

        {detailState.showLocalDraftCard ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoLabel}>Local draft</Text>
            <Text style={styles.infoValue}>{detailState.localDraftCopy}</Text>
            {linkedDraft ? (
              <Text style={styles.infoMono}>
                {getDraftUriLabel(linkedDraft.uri)}
              </Text>
            ) : null}
          </View>
        ) : null}

        {uploadStatus ? (
          <View style={styles.infoGrid}>
            <View style={styles.infoCardHalf}>
              <Text style={styles.infoLabel}>Moderation</Text>
              <Text style={styles.infoValue}>
                {getUploadModerationLabel(uploadStatus.moderationStatus)}
              </Text>
              <Text style={styles.infoBody}>
                Creator-visible at every step.
              </Text>
            </View>
            <View style={styles.infoCardHalf}>
              <Text style={styles.infoLabel}>Visibility</Text>
              <Text style={styles.infoValue}>Self-visible</Text>
              <Text style={styles.infoBody}>
                {configQuery.data?.copy.moderationNotice ??
                  'Uploads may stay visible to you while under review.'}
              </Text>
            </View>
          </View>
        ) : null}

        {uploadDraft.isError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Upload needs attention</Text>
            <Text style={styles.errorBody}>
              {uploadDraft.error instanceof Error
                ? uploadDraft.error.message
                : 'The draft could not be uploaded.'}
            </Text>
            {detailState.showUploadButton ? (
              <Text style={styles.errorBody}>
                Keep the draft on this screen. Circle retries when you return to
                the app with connectivity, or you can retry manually now.
              </Text>
            ) : null}
          </View>
        ) : null}

        {canSendCurrentUploadTarget ? (
          <Pressable
            accessibilityLabel={
              isUploading
                ? `Uploading ${uploadProgressPercent}%`
                : uploadDraft.isError
                  ? 'Retry upload'
                  : 'Send saved draft'
            }
            accessibilityRole="button"
            disabled={isUploading}
            onPress={() => uploadDraft.mutate()}
            style={[
              styles.primaryButton,
              isUploading && styles.primaryButtonDisabled,
            ]}
            testID="upload-detail.send-draft"
          >
            <Text style={styles.primaryButtonText}>
              {isUploading
                ? `Uploading ${uploadProgressPercent}%`
                : uploadDraft.isError
                  ? 'Retry upload'
                  : 'Send saved draft'}
            </Text>
          </Pressable>
        ) : null}

        {canRefreshExpiredUpload ? (
          <Pressable
            accessibilityLabel="Create a fresh upload link"
            accessibilityRole="button"
            disabled={isRefreshingUploadSlot || createUploadIntent.isPending}
            onPress={() => {
              void createFreshUploadSlot();
            }}
            style={[
              styles.primaryButton,
              (isRefreshingUploadSlot || createUploadIntent.isPending) &&
                styles.primaryButtonDisabled,
            ]}
            testID="upload-detail.refresh-upload-link"
          >
            <Text style={styles.primaryButtonText}>
              {isRefreshingUploadSlot || createUploadIntent.isPending
                ? 'Preparing...'
                : 'Create fresh upload link'}
            </Text>
          </Pressable>
        ) : null}

        {refreshUploadError ? (
          <Text style={styles.errorBody}>{refreshUploadError}</Text>
        ) : null}

        <View style={styles.footerRow}>
          <Pressable
            accessibilityLabel={
              isPublished ? 'Back to feed' : 'Minimize upload'
            }
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={isPublished ? styles.primaryButton : styles.secondaryButton}
            testID="upload-detail.back-to-feed"
          >
            <Text
              style={
                isPublished
                  ? styles.primaryButtonText
                  : styles.secondaryButtonText
              }
            >
              {isPublished ? 'Back to feed' : 'Minimize'}
            </Text>
          </Pressable>
          {detailState.showRecordNewDraftLink ? (
            <Link href="/record" asChild>
              <Pressable
                accessibilityLabel="Record a new draft"
                accessibilityRole="button"
                style={styles.secondaryButton}
                testID="upload-detail.record-new-draft"
              >
                <Text style={styles.secondaryButtonText}>
                  Record a new draft
                </Text>
              </Pressable>
            </Link>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function getCompactStatusLabel(label: string) {
  if (label.length <= 12) {
    return label;
  }

  return label.replace('Waiting for ', '');
}

function getDraftUriLabel(uri: string) {
  const segments = uri.split('/');
  return segments[segments.length - 1] ?? uri;
}

function uploadDraftExpired(expiresAt: string | null | undefined) {
  return Boolean(
    expiresAt &&
    !Number.isNaN(Date.parse(expiresAt)) &&
    Date.parse(expiresAt) <= Date.now(),
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 44,
  },
  navIconButton: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  navIconButtonText: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  backgroundOrbPrimary: {
    display: 'none',
    position: 'absolute',
    bottom: 40,
    left: -70,
    height: 260,
    width: 260,
    borderRadius: shape.circleRadius,
    backgroundColor: 'rgba(255,255,255,0.026)',
  },
  backgroundOrbSecondary: {
    display: 'none',
    position: 'absolute',
    top: 110,
    right: -84,
    height: 260,
    width: 260,
    borderRadius: shape.circleRadius,
    backgroundColor: 'rgba(255,255,255,0.038)',
  },
  topRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    width: '100%',
  },
  hiddenTopRow: {
    display: 'none',
  },
  topCopy: {
    flex: 1,
    gap: 5,
    alignItems: 'center',
  },
  topEyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  topTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '600',
  },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 42,
    width: 42,
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconButtonText: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  topAction: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    borderRadius: shape.buttonRadius,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255,255,255,0.03)',
    paddingHorizontal: 14,
  },
  topActionText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  heroCard: {
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 0,
    paddingTop: 20,
    paddingBottom: 8,
    width: '100%',
  },
  heroStatusRow: {
    display: 'none',
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroStatusBadge: {
    borderRadius: shape.buttonRadius,
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  heroStatusBadgeSuccess: {
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  heroStatusBadgeDanger: {
    backgroundColor: 'rgba(255,107,107,0.18)',
  },
  heroStatusText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  heroStatusTextSuccess: {
    color: colors.background,
  },
  heroStatusTextDanger: {
    color: colors.destructive,
  },
  heroStatusHint: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'right',
  },
  ringWrap: {
    alignItems: 'center',
    height: RING_SIZE,
    justifyContent: 'center',
    width: RING_SIZE,
  },
  ringTrack: {
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: RING_SIZE / 2,
    borderWidth: 1,
    height: RING_SIZE,
    position: 'absolute',
    width: RING_SIZE,
  },
  ringProgress: {
    borderColor: colors.textPrimary,
    borderRadius: RING_SIZE / 2,
    borderWidth: 2,
    height: RING_SIZE - 8,
    position: 'absolute',
    width: RING_SIZE - 8,
  },
  ringProgressPublished: {
    borderColor: 'rgba(255,255,255,0.88)',
  },
  ringProgressDanger: {
    borderColor: colors.destructive,
  },
  thumbCircle: {
    backgroundColor: colors.surface2,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.circleRadius,
    borderWidth: StyleSheet.hairlineWidth,
    height: 176,
    overflow: 'hidden',
    width: 176,
    shadowColor: '#000',
    shadowOffset: { height: 18, width: 0 },
    shadowOpacity: 0.36,
    shadowRadius: 30,
  },
  posterImage: {
    height: '100%',
    width: '100%',
  },
  thumbFallback: {
    alignItems: 'center',
    flex: 1,
    gap: 8,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  thumbFallbackTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  thumbFallbackBody: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: 23,
    fontWeight: '600',
    textAlign: 'center',
  },
  heroBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
  },
  heroMetaRow: {
    display: 'none',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  uploadIdPill: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  uploadIdText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  heroMetaPill: {
    borderRadius: shape.buttonRadius,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  heroMetaPillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  recoveryNote: {
    width: '100%',
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  heroNote: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  stepCard: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    maxWidth: 340,
    paddingHorizontal: 4,
    paddingVertical: 10,
    width: '100%',
  },
  stepRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  stepRowPending: {
    opacity: 0.46,
  },
  stepIndicator: {
    alignItems: 'center',
    borderColor: colors.textSecondary,
    borderRadius: shape.circleRadius,
    borderWidth: 1,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  stepIndicatorComplete: {
    backgroundColor: colors.textPrimary,
    borderColor: colors.textPrimary,
  },
  stepIndicatorCurrent: {
    borderColor: colors.textPrimary,
  },
  stepIndicatorCurrentDanger: {
    borderColor: colors.destructive,
  },
  stepIndicatorCheck: {
    color: colors.background,
    fontSize: 8,
    fontWeight: '700',
  },
  stepIndicatorDot: {
    backgroundColor: colors.textPrimary,
    borderRadius: shape.circleRadius,
    height: 8,
    width: 8,
  },
  stepCopy: {
    flex: 1,
    gap: 3,
  },
  stepTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  stepTitlePending: {
    color: colors.textSecondary,
  },
  stepBody: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  stepDetail: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  infoGrid: {
    display: 'none',
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  infoCard: {
    backgroundColor: colors.surface1,
    borderRadius: 24,
    gap: 8,
    padding: 18,
    width: '100%',
  },
  infoCardHalf: {
    flex: 1,
    backgroundColor: colors.surface1,
    borderRadius: 24,
    gap: 8,
    padding: 18,
  },
  infoLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    textTransform: 'uppercase',
  },
  infoValue: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  infoBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  infoMono: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 20,
  },
  errorCard: {
    backgroundColor: 'rgba(255,107,107,0.12)',
    borderColor: 'rgba(255,107,107,0.22)',
    borderRadius: 24,
    borderWidth: 1,
    gap: 8,
    padding: 18,
  },
  errorTitle: {
    color: colors.destructive,
    fontSize: 18,
    fontWeight: '600',
  },
  errorBody: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 52,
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
    backgroundColor: colors.surface1,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flex: 1,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'stretch',
    width: '100%',
  },
});
