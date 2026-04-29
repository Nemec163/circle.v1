import type {
  UploadLifecycleStatus,
  UploadModerationStatus,
} from '@circle/contracts';

export type UploadJourneyStepState = 'complete' | 'current' | 'pending';

export type UploadJourneyStep = {
  key: 'uploading' | 'processing' | 'review' | 'outcome';
  label: string;
  sub: string;
  detail: string;
  state: UploadJourneyStepState;
};

export type UploadJourneyState = {
  progress: number;
  steps: UploadJourneyStep[];
};

type UploadJourneyStateParams = {
  detailCopy: string;
  failureMessage?: string | null;
  isErrorWithoutStatus: boolean;
  isLoadingWithoutStatus: boolean;
  isUploading: boolean;
  moderationStatus?: UploadModerationStatus;
  progressPercent: number;
  status?: UploadLifecycleStatus;
};

const TOTAL_STEPS = 4;

export function getUploadJourneyState(
  params: UploadJourneyStateParams,
): UploadJourneyState {
  if (params.isUploading) {
    return buildJourneyState({
      currentIndex: 0,
      currentDetail: `${clampPercent(params.progressPercent)}%`,
      progress: progressWithinStep(
        0,
        clampPercent(params.progressPercent) / 100,
      ),
      steps: {
        uploading: {
          label: 'Uploading',
          sub: 'Sending the saved draft from this device.',
        },
      },
    });
  }

  if (params.isLoadingWithoutStatus || params.isErrorWithoutStatus) {
    return buildJourneyState({
      currentIndex: 0,
      currentDetail: 'Now',
      progress: 0.05,
      steps: {
        uploading: {
          label: 'Recovering',
          sub: params.detailCopy,
        },
      },
    });
  }

  switch (params.status) {
    case 'waiting_for_upload':
      return buildJourneyState({
        currentIndex: 0,
        currentDetail: 'Ready',
        progress: 0.08,
        steps: {
          uploading: {
            label: 'Ready to upload',
            sub: 'Your saved draft is still on this device.',
          },
        },
      });
    case 'processing':
      return buildJourneyState({
        currentIndex: 1,
        currentDetail: 'Now',
        progress: progressWithinStep(1, 0.55),
        steps: {
          processing: {
            label: 'Processing',
            sub: 'Shaping playback and moderation assets.',
          },
        },
      });
    case 'ready':
      switch (params.moderationStatus) {
        case 'published':
          return buildJourneyState({
            currentIndex: 3,
            currentDetail: 'Live',
            progress: 1,
            completedUpTo: 2,
            steps: {
              outcome: {
                label: 'Published',
                sub: 'Your circle is live in the feed.',
              },
            },
          });
        case 'rejected':
          return buildJourneyState({
            currentIndex: 3,
            currentDetail: 'Done',
            progress: 1,
            completedUpTo: 2,
            steps: {
              outcome: {
                label: 'Rejected',
                sub:
                  params.failureMessage ??
                  'This circle stays out of the public feed.',
              },
            },
          });
        default:
          return buildJourneyState({
            currentIndex: 2,
            currentDetail: 'Now',
            progress: progressWithinStep(2, 0.5),
          });
      }
    case 'failed':
      return buildJourneyState({
        currentIndex: 0,
        currentDetail: 'Retry',
        progress: 0.12,
        steps: {
          uploading: {
            label: 'Upload failed',
            sub:
              params.failureMessage ??
              'This draft needs another upload attempt.',
          },
        },
      });
    case 'uploading':
      return buildJourneyState({
        currentIndex: 0,
        currentDetail: 'Now',
        progress: progressWithinStep(0, 0.65),
      });
    default:
      return buildJourneyState({
        currentIndex: 0,
        currentDetail: 'Now',
        progress: 0.05,
        steps: {
          uploading: {
            label: 'Recovering',
            sub: params.detailCopy,
          },
        },
      });
  }
}

function buildJourneyState({
  completedUpTo,
  currentDetail,
  currentIndex,
  progress,
  steps,
}: {
  completedUpTo?: number;
  currentDetail: string;
  currentIndex: number;
  progress: number;
  steps?: Partial<
    Record<UploadJourneyStep['key'], Pick<UploadJourneyStep, 'label' | 'sub'>>
  >;
}): UploadJourneyState {
  const resolvedCompletedUpTo = completedUpTo ?? currentIndex - 1;

  const items: UploadJourneyStep[] = [
    {
      key: 'uploading',
      label: 'Uploading',
      sub: 'Sending the saved draft from this device.',
      detail: '',
      state: 'pending',
    },
    {
      key: 'processing',
      label: 'Processing',
      sub: 'Shaping playback and moderation assets.',
      detail: '',
      state: 'pending',
    },
    {
      key: 'review',
      label: 'Under review',
      sub: 'Your circle is visible to you while review finishes.',
      detail: '',
      state: 'pending',
    },
    {
      key: 'outcome',
      label: 'Published',
      sub: 'Your circle is live in the feed.',
      detail: '',
      state: 'pending',
    },
  ];

  return {
    progress: clampProgress(progress),
    steps: items.map((step, index) => {
      const override = steps?.[step.key];

      if (index <= resolvedCompletedUpTo) {
        return {
          ...step,
          ...override,
          detail: 'Done',
          state: 'complete',
        };
      }

      if (index === currentIndex) {
        return {
          ...step,
          ...override,
          detail: currentDetail,
          state: 'current',
        };
      }

      return {
        ...step,
        ...override,
      };
    }),
  };
}

function progressWithinStep(stepIndex: number, stepProgress: number) {
  return (stepIndex + Math.max(0, Math.min(stepProgress, 1))) / TOTAL_STEPS;
}

function clampPercent(value: number) {
  return Math.max(0, Math.min(Math.round(value), 100));
}

function clampProgress(value: number) {
  return Math.max(0.02, Math.min(value, 1));
}
