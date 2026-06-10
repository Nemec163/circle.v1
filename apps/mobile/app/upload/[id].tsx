import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { Link, type Href, useLocalSearchParams, useRouter } from 'expo-router';
import {
  onlineManager,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { DraftPreview } from '../../src/components/draft-preview';
import { Icon, TopNav } from '../../src/components/mobile-chrome';
import { useCreateUploadIntent } from '../../src/hooks/use-create-upload-intent';
import { useUploadStatus } from '../../src/hooks/use-upload-status';
import {
  mobileApiBaseUrl,
  mobileApiClient,
} from '../../src/lib/circle-api-client';
import { uploadRecordingDraft } from '../../src/lib/direct-upload';
import { ensurePushNotificationsRegistered } from '../../src/lib/push-notifications';
import { linkRecordingDraftToUpload } from '../../src/lib/recording-draft';
import {
  getUploadDetailState,
  getUploadFailureRecoveryAction,
  shouldShowUploadDraftPreview,
} from '../../src/lib/upload-detail-state';
import { getUploadJourneyState } from '../../src/lib/upload-journey-state';
import { getUploadStatusTone } from '../../src/lib/upload-status-ui';
import { buildUploadIntentRequestWithPreflight } from '../../src/lib/upload-preflight';
import { recordingDraftStorage } from '../../src/lib/recording-draft-storage';
import { useMobileShellStore } from '../../src/store/mobile-shell-store';

const RING_SIZE = 188;
const PUSH_PROMPT_UPLOAD_STATES = new Set(['processing', 'ready']);

export default function UploadDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const queryClient = useQueryClient();
  const isOnline = useSyncExternalStore(
    (onStoreChange) => onlineManager.subscribe(onStoreChange),
    () => onlineManager.isOnline(),
    () => true,
  );
  const autoUploadStartedForIdRef = useRef<string | null>(null);
  const autoRetriedOfflineFailureRef = useRef<string | null>(null);
  const autoReturnToFeedRef = useRef(false);
  const autoReturnedForIdRef = useRef<string | null>(null);
  const offlineUploadFailureRef = useRef<string | null>(null);
  const pushPromptedForUploadIdRef = useRef<string | null>(null);
  const previousUploadStatusRef = useRef<{
    status: string | null;
    uploadId: string | null;
  }>({ status: null, uploadId: null });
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
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const clearRecordingDraft = useMobileShellStore(
    (state) => state.clearRecordingDraft,
  );
  const [uploadProgress, setUploadProgress] = useState(0);
  const [refreshUploadError, setRefreshUploadError] = useState<string | null>(
    null,
  );
  const [isRefreshingUploadSlot, setIsRefreshingUploadSlot] = useState(false);
  const hasLinkedDraft = Boolean(linkedDraft);
  const hasUploadTarget = Boolean(persistedUpload?.uploadUrl);
  const hasExpiredUploadTarget = uploadDraftExpired(persistedUpload?.expiresAt);
  const uploadDraft = useMutation({
    mutationFn: async () => {
      if (!id || !persistedUpload || !linkedDraft) {
        throw new Error(
          'Record a draft first, then publish it from this screen.',
        );
      }

      await uploadRecordingDraft({
        apiBaseUrl: mobileApiBaseUrl,
        draft: linkedDraft,
        expiresAt: persistedUpload.expiresAt,
        onProgress: setUploadProgress,
        sessionToken,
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
      autoReturnToFeedRef.current = true;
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
    hasUploadTarget,
    isErrorWithoutStatus: uploadQuery.isError && !uploadStatus,
    isLoadingWithoutStatus: uploadQuery.isLoading && !uploadStatus,
    isUploading,
    moderationStatus: uploadStatus?.moderationStatus,
    progressPercent: uploadProgressPercent,
    status: uploadStatus?.status,
  });
  const canSendCurrentUploadTarget =
    detailState.showUploadButton && !hasExpiredUploadTarget;
  const failureRecoveryAction = getUploadFailureRecoveryAction({
    failureCode: uploadStatus?.failureCode,
    hasExpiredUploadTarget,
    hasLinkedDraft,
    hasUploadTarget,
    isUploadDraftError: uploadDraft.isError,
    status: uploadStatus?.status,
  });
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
  const canFocusUploadInFeed = Boolean(
    id && uploadStatus?.status === 'ready' && uploadStatus.playbackUrl,
  );
  const statusTone = getUploadStatusTone(
    uploadStatus?.status,
    uploadStatus?.moderationStatus,
  );
  const isErrorTone = statusTone === 'danger' || uploadDraft.isError;
  const showDraftPreview = shouldShowUploadDraftPreview({
    hasLinkedDraft,
    isUploading,
    status: uploadStatus?.status,
  });
  const localUploadFailureMessage = uploadDraft.isError
    ? getUploadDraftErrorMessage(uploadDraft.error)
    : null;
  const uploadFailureMessage =
    uploadStatus?.status === 'failed' ? uploadStatus.failureMessage : null;
  const technicalFailureMessage =
    refreshUploadError ??
    localUploadFailureMessage ??
    uploadFailureMessage ??
    null;
  const heroBody = failureRecoveryAction
    ? failureRecoveryAction.summary
    : detailState.copy;
  const isFailureActionPending =
    failureRecoveryAction?.kind === 'retry-upload'
      ? uploadDraft.isPending
      : failureRecoveryAction?.kind === 'refresh-slot'
        ? isRefreshingUploadSlot || createUploadIntent.isPending
        : false;
  const failureActionButtonText = getFailureActionButtonText(
    failureRecoveryAction,
    isFailureActionPending,
    uploadProgressPercent,
  );
  const failureActionTestId = failureRecoveryAction
    ? getFailureActionTestId(failureRecoveryAction.kind)
    : undefined;

  useEffect(() => {
    if (id && hasLinkedDraft) {
      autoReturnToFeedRef.current = true;
    }
  }, [hasLinkedDraft, id]);

  useEffect(() => {
    const status = uploadStatus?.status ?? null;
    const previousUploadStatus = previousUploadStatusRef.current;
    const previousStatus =
      previousUploadStatus.uploadId === id ? previousUploadStatus.status : null;

    previousUploadStatusRef.current = {
      status,
      uploadId: id ?? null,
    };

    if (
      !id ||
      !status ||
      !PUSH_PROMPT_UPLOAD_STATES.has(status) ||
      PUSH_PROMPT_UPLOAD_STATES.has(previousStatus ?? '') ||
      pushPromptedForUploadIdRef.current === id ||
      AppState.currentState !== 'active'
    ) {
      return;
    }

    pushPromptedForUploadIdRef.current = id;
    void ensurePushNotificationsRegistered({ promptIfNeeded: true });
  }, [id, uploadStatus?.status]);

  useEffect(() => {
    if (
      !id ||
      !isPublished ||
      !canFocusUploadInFeed ||
      !autoReturnToFeedRef.current ||
      autoReturnedForIdRef.current === id
    ) {
      return;
    }

    autoReturnedForIdRef.current = id;
    goToFeed();
  }, [canFocusUploadInFeed, id, isPublished]);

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
    if (
      !uploadDraft.isError ||
      isOnline ||
      !failureRecoveryAction ||
      failureRecoveryAction.kind === 're-record'
    ) {
      return;
    }

    offlineUploadFailureRef.current = getUploadFailureInstanceKey(
      id,
      localUploadFailureMessage,
      uploadDraft.failureCount,
    );
  }, [
    failureRecoveryAction?.kind,
    id,
    isOnline,
    localUploadFailureMessage,
    uploadDraft.failureCount,
    uploadDraft.isError,
  ]);

  useEffect(() => {
    const failureKey = offlineUploadFailureRef.current;

    if (
      !isOnline ||
      !failureKey ||
      !failureRecoveryAction ||
      failureRecoveryAction.kind === 're-record' ||
      uploadDraft.isPending ||
      autoRetriedOfflineFailureRef.current === failureKey
    ) {
      return;
    }

    autoRetriedOfflineFailureRef.current = failureKey;
    runFailureRecoveryAction();
  }, [
    failureRecoveryAction?.kind,
    isOnline,
    uploadDraft.isPending,
    technicalFailureMessage,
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
          setIsRefreshingUploadSlot(false);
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

  function runFailureRecoveryAction() {
    switch (failureRecoveryAction?.kind) {
      case 'retry-upload':
        setRefreshUploadError(null);
        uploadDraft.mutate();
        return;
      case 'refresh-slot':
        void createFreshUploadSlot();
        return;
      case 're-record':
        router.push('/record');
        return;
      default:
        return;
    }
  }

  function goToFeed() {
    if (id && canFocusUploadInFeed) {
      router.replace({
        pathname: '/',
        params: { focusUploadId: id },
      } as unknown as Href);
      return;
    }

    router.replace('/');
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
            onPress={goToFeed}
            style={styles.navIconButton}
            testID="upload-detail.close"
          >
            <Icon name="close" size={22} />
          </Pressable>
        }
        right={
          <Link href="/profile/uploads" asChild>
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
        <View style={styles.heroCard}>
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
                  {linkedDraft ? (
                    <Text style={styles.thumbFallbackBody}>Saved</Text>
                  ) : null}
                </View>
              )}
            </View>
          </View>

          <Text style={styles.heroTitle}>{detailState.title}</Text>
          <Text style={styles.heroBody}>{heroBody}</Text>
          {isShowingLocalRecovery ? (
            <View style={styles.recoveryNote}>
              <Text style={styles.heroNote}>
                You're offline. Showing the last saved state.
              </Text>
            </View>
          ) : null}
        </View>

        {showDraftPreview && linkedDraft ? (
          <DraftPreview
            compact
            testID="upload-detail.draft-preview"
            uri={linkedDraft.uri}
          />
        ) : null}

        <View style={styles.statusPanel}>
          <View style={styles.statusPanelTop}>
            <Text style={styles.statusLabel}>{detailState.label}</Text>
            {isUploading ? (
              <Text style={styles.statusPercent}>{uploadProgressPercent}%</Text>
            ) : null}
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                isPublished && styles.progressFillPublished,
                isErrorTone && styles.progressFillDanger,
                {
                  width: `${Math.round(
                    Math.max(journeyState.progress, 0.04) * 100,
                  )}%`,
                },
              ]}
            />
          </View>
        </View>

        {detailState.showLocalDraftCard ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoValue}>{detailState.localDraftCopy}</Text>
          </View>
        ) : null}

        {failureRecoveryAction ? (
          <Pressable
            accessibilityLabel={failureActionButtonText}
            accessibilityRole="button"
            disabled={isFailureActionPending}
            onPress={runFailureRecoveryAction}
            style={[
              styles.primaryButton,
              isFailureActionPending && styles.primaryButtonDisabled,
            ]}
            testID={failureActionTestId}
          >
            <Text style={styles.primaryButtonText}>
              {failureActionButtonText}
            </Text>
          </Pressable>
        ) : null}

        {technicalFailureMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Failure details</Text>
            <Text style={styles.errorBody}>{technicalFailureMessage}</Text>
          </View>
        ) : null}

        <View style={styles.footerRow}>
          <Pressable
            accessibilityLabel={isPublished ? 'Back to feed' : 'Done'}
            accessibilityRole="button"
            onPress={goToFeed}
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
              {isPublished ? 'Back to feed' : 'Done'}
            </Text>
          </Pressable>
          {detailState.showRecordNewDraftLink && !failureRecoveryAction ? (
            <Link href="/record" asChild>
              <Pressable
                accessibilityLabel="Record again"
                accessibilityRole="button"
                style={styles.secondaryButton}
                testID="upload-detail.record-new-draft"
              >
                <Text style={styles.secondaryButtonText}>Record again</Text>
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

function getUploadDraftErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'The draft could not be uploaded.';
}

function getFailureActionButtonText(
  action: ReturnType<typeof getUploadFailureRecoveryAction>,
  isPending: boolean,
  uploadProgressPercent: number,
) {
  if (!action) {
    return '';
  }

  if (!isPending) {
    return action.label;
  }

  if (action.kind === 'retry-upload') {
    return `Publishing ${uploadProgressPercent}%`;
  }

  if (action.kind === 'refresh-slot') {
    return 'Preparing…';
  }

  return action.label;
}

function getFailureActionTestId(
  kind: NonNullable<ReturnType<typeof getUploadFailureRecoveryAction>>['kind'],
) {
  switch (kind) {
    case 'retry-upload':
      return 'upload-detail.send-draft';
    case 'refresh-slot':
      return 'upload-detail.refresh-upload-link';
    case 're-record':
      return 'upload-detail.record-new-draft';
  }
}

function getUploadFailureInstanceKey(
  uploadId: string | undefined,
  failureMessage: string | null,
  failureCount: number,
) {
  return `${uploadId ?? 'unknown'}:${failureCount}:${failureMessage ?? 'unknown'}`;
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
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 36,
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
    gap: 10,
    paddingHorizontal: 0,
    paddingTop: 8,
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
    height: 164,
    overflow: 'hidden',
    width: 164,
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
  statusPanel: {
    backgroundColor: colors.surface1,
    borderRadius: 22,
    gap: 12,
    maxWidth: 340,
    padding: 16,
    width: '100%',
  },
  statusPanelTop: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  statusLabel: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  statusPercent: {
    color: colors.textSecondary,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  progressTrack: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: shape.buttonRadius,
    height: 6,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    height: '100%',
  },
  progressFillPublished: {
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  progressFillDanger: {
    backgroundColor: colors.destructive,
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
