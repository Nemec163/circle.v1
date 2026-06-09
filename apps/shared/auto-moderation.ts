export const AUTO_MODERATION_POLICY_VERSION = '2026-04-22.phase1';
export const AUTO_MODERATION_PRIMARY_VENDOR = 'openai';
export const AUTO_MODERATION_ESCALATION_VENDOR = 'rekognition';

const DEFAULT_MAX_FRAME_COUNT = 8;
const MIN_FRAME_TIME_SECONDS = 0.25;
const HIGH_SEVERITY_THRESHOLD = 0.82;
const REVIEW_THRESHOLD = 0.32;
const TRANSCRIPT_RED_THRESHOLD = 0.88;
const TRANSCRIPT_REVIEW_THRESHOLD = 0.45;

const HIGH_SEVERITY_KEYS = new Set([
  'sexual',
  'sexual/minors',
  'violence/graphic',
  'illicit/violent',
]);

const REVIEW_KEYS = new Set([
  ...HIGH_SEVERITY_KEYS,
  'violence',
  'harassment',
  'harassment/threatening',
  'hate',
  'hate/threatening',
  'self-harm',
  'self-harm/intent',
  'self-harm/instructions',
  'illicit',
]);

export type AutoModerationOutcome = 'green' | 'gray' | 'red';

export type ModerationCategory = {
  flagged: boolean;
  key: string;
  score: number;
};

export type ModeratedFrame = {
  actualTimeSeconds?: number | null;
  categories: ModerationCategory[];
  requestedTimeSeconds: number;
  thumbnailUrl: string | null;
};

export type EvidenceFrame = {
  actualTimeSeconds: number | null;
  labels: ModerationCategory[];
  requestedTimeSeconds: number;
  thumbnailUrl: string;
};

export type VisualModerationSummary = {
  evidenceFrames: EvidenceFrame[];
  flaggedFrameCount: number;
  outcome: AutoModerationOutcome;
  reasons: string[];
  reviewedFrameCount: number;
  reviewedAt: string | null;
  status: 'completed' | 'failed' | 'skipped';
  topLabels: ModerationCategory[];
  vendor: 'none' | 'openai';
};

export type TranscriptFlag = {
  excerpt: string | null;
  flagged: boolean;
  key: string;
  score: number;
};

export type TranscriptModerationSummary = {
  flags: TranscriptFlag[];
  outcome: AutoModerationOutcome | null;
  reasons: string[];
  reviewedAt: string | null;
  status: 'completed' | 'disabled' | 'failed' | 'pending' | 'skipped';
  transcript: string | null;
  vendor: 'none' | 'openai';
};

export type RiskSummary = {
  channels: {
    transcript: AutoModerationOutcome | null;
    visual: AutoModerationOutcome | null;
  };
  hasAutomatedEvidence: boolean;
  outcome: AutoModerationOutcome;
  reasons: string[];
};

export function buildModerationCategoryList(params: {
  categories?: Record<string, boolean>;
  categoryScores?: Record<string, number>;
}) {
  const keys = new Set([
    ...Object.keys(params.categories ?? {}),
    ...Object.keys(params.categoryScores ?? {}),
  ]);

  return [...keys]
    .map((key) => ({
      key,
      flagged: Boolean(params.categories?.[key]),
      score: normalizeScore(params.categoryScores?.[key]),
    }))
    .sort(compareCategoriesBySeverity);
}

export function aggregateVisualModeration(params: {
  frames: ModeratedFrame[];
  reviewedAt?: string | null;
  vendor?: 'none' | 'openai';
}) {
  if (params.frames.length === 0) {
    return {
      evidenceFrames: [],
      flaggedFrameCount: 0,
      outcome: 'gray',
      reasons: ['visual_unavailable'],
      reviewedFrameCount: 0,
      reviewedAt: params.reviewedAt ?? null,
      status: 'skipped',
      topLabels: [],
      vendor: params.vendor ?? 'none',
    } satisfies VisualModerationSummary;
  }

  let redFrameCount = 0;
  let grayFrameCount = 0;
  const reasons = new Set<string>();
  const evidenceFrames: EvidenceFrame[] = [];
  const maxScoresByLabel = new Map<string, ModerationCategory>();

  for (const frame of params.frames) {
    const topLabels = frame.categories
      .filter((label) => label.score >= REVIEW_THRESHOLD)
      .sort(compareCategoriesBySeverity)
      .slice(0, 3);
    const highestLabel = frame.categories[0] ?? null;
    const hasExtremeMinorSexual =
      getCategoryScore(frame.categories, 'sexual/minors') >= 0.7;
    const severeScore = getHighestScore(frame.categories, HIGH_SEVERITY_KEYS);
    const reviewScore = getHighestScore(frame.categories, REVIEW_KEYS);
    const frameIsRed =
      hasExtremeMinorSexual || severeScore >= HIGH_SEVERITY_THRESHOLD;
    const frameIsGray =
      frameIsRed ||
      reviewScore >= REVIEW_THRESHOLD ||
      frame.categories.some((label) => label.flagged);

    if (frameIsRed) {
      redFrameCount += 1;
    } else if (frameIsGray) {
      grayFrameCount += 1;
    }

    if (hasExtremeMinorSexual) {
      reasons.add('visual_sexual_minors_detected');
    } else if (frameIsRed) {
      reasons.add('visual_high_severity_multi_frame_candidate');
    } else if (frameIsGray && highestLabel) {
      reasons.add(`visual_review_required:${highestLabel.key}`);
    }

    if (
      frame.thumbnailUrl &&
      topLabels.length > 0 &&
      evidenceFrames.length < 3
    ) {
      evidenceFrames.push({
        actualTimeSeconds: frame.actualTimeSeconds ?? null,
        labels: topLabels,
        requestedTimeSeconds: frame.requestedTimeSeconds,
        thumbnailUrl: frame.thumbnailUrl,
      });
    }

    for (const label of frame.categories) {
      const current = maxScoresByLabel.get(label.key);

      if (!current || label.score > current.score) {
        maxScoresByLabel.set(label.key, label);
      }
    }
  }

  const outcome =
    redFrameCount >= 2 || reasons.has('visual_sexual_minors_detected')
      ? ('red' as const)
      : redFrameCount >= 1 || grayFrameCount >= 1
        ? ('gray' as const)
        : ('green' as const);

  if (outcome === 'green') {
    reasons.add('visual_clear');
  }

  return {
    evidenceFrames,
    flaggedFrameCount: redFrameCount + grayFrameCount,
    outcome,
    reasons: [...reasons],
    reviewedFrameCount: params.frames.length,
    reviewedAt: params.reviewedAt ?? null,
    status: 'completed',
    topLabels: [...maxScoresByLabel.values()]
      .sort(compareCategoriesBySeverity)
      .slice(0, 8),
    vendor: params.vendor ?? 'openai',
  } satisfies VisualModerationSummary;
}

export function aggregateTranscriptModeration(params: {
  categories?: ModerationCategory[];
  disabled?: boolean;
  failed?: boolean;
  pending?: boolean;
  reviewedAt?: string | null;
  skippedReason?: string;
  transcript?: string | null;
  vendor?: 'none' | 'openai';
}) {
  if (params.disabled) {
    return {
      flags: [],
      outcome: null,
      reasons: ['transcript_disabled'],
      reviewedAt: null,
      status: 'disabled',
      transcript: null,
      vendor: 'none',
    } satisfies TranscriptModerationSummary;
  }

  if (params.failed) {
    return {
      flags: [],
      outcome: null,
      reasons: ['transcript_failed'],
      reviewedAt: params.reviewedAt ?? null,
      status: 'failed',
      transcript: null,
      vendor: params.vendor ?? 'openai',
    } satisfies TranscriptModerationSummary;
  }

  if (params.pending) {
    return {
      flags: [],
      outcome: null,
      reasons: ['transcript_pending'],
      reviewedAt: null,
      status: 'pending',
      transcript: null,
      vendor: params.vendor ?? 'openai',
    } satisfies TranscriptModerationSummary;
  }

  const categories = [...(params.categories ?? [])].sort(
    compareCategoriesBySeverity,
  );

  if (categories.length === 0 && !params.transcript) {
    return {
      flags: [],
      outcome: null,
      reasons: [params.skippedReason ?? 'transcript_skipped'],
      reviewedAt: params.reviewedAt ?? null,
      status: 'skipped',
      transcript: null,
      vendor: params.vendor ?? 'none',
    } satisfies TranscriptModerationSummary;
  }

  const flags = categories
    .filter(
      (label) =>
        label.score >= TRANSCRIPT_REVIEW_THRESHOLD || Boolean(label.flagged),
    )
    .slice(0, 8)
    .map((label) => ({
      excerpt: buildTranscriptExcerpt(params.transcript ?? null),
      flagged: label.flagged,
      key: label.key,
      score: label.score,
    }));
  const highestSevereScore = getHighestScore(categories, HIGH_SEVERITY_KEYS);
  const highestReviewScore = getHighestScore(categories, REVIEW_KEYS);
  const outcome =
    highestSevereScore >= TRANSCRIPT_RED_THRESHOLD
      ? ('red' as const)
      : highestReviewScore >= TRANSCRIPT_REVIEW_THRESHOLD ||
          categories.some((label) => label.flagged)
        ? ('gray' as const)
        : ('green' as const);
  const reasons =
    outcome === 'green'
      ? ['transcript_clear']
      : flags.length === 0
        ? ['transcript_review_required']
        : flags.map((flag) => `transcript_review_required:${flag.key}`);

  return {
    flags,
    outcome,
    reasons,
    reviewedAt: params.reviewedAt ?? null,
    status: 'completed',
    transcript: normalizeTranscript(params.transcript ?? null),
    vendor: params.vendor ?? 'openai',
  } satisfies TranscriptModerationSummary;
}

export function combineModerationSummaries(params: {
  transcript: TranscriptModerationSummary;
  visual: VisualModerationSummary;
}) {
  const reasons = new Set<string>([
    ...params.visual.reasons,
    ...params.transcript.reasons,
  ]);
  const transcriptOutcome =
    params.transcript.status === 'completed' ? params.transcript.outcome : null;
  const transcriptNeedsManualReview =
    params.transcript.status === 'failed' ||
    params.transcript.status === 'pending' ||
    params.transcript.status === 'skipped';
  const visualOutcome =
    params.visual.status === 'completed' ? params.visual.outcome : null;
  const outcome =
    visualOutcome === 'red' || transcriptOutcome === 'red'
      ? ('red' as const)
      : visualOutcome === 'gray' ||
          transcriptOutcome === 'gray' ||
          transcriptNeedsManualReview
        ? ('gray' as const)
        : visualOutcome === 'green'
          ? ('green' as const)
          : ('gray' as const);

  if (outcome === 'green') {
    reasons.add('all_signals_clear');
  }

  return {
    channels: {
      transcript: transcriptOutcome,
      visual: visualOutcome,
    },
    hasAutomatedEvidence:
      params.visual.status === 'completed' ||
      params.transcript.status === 'completed',
    outcome,
    reasons: [...reasons],
  } satisfies RiskSummary;
}

export function mapOutcomeToPreflightDecision(outcome: AutoModerationOutcome) {
  switch (outcome) {
    case 'green':
      return 'allow' as const;
    case 'gray':
      return 'manual_allow' as const;
    case 'red':
      return 'block' as const;
  }
}

export function buildModerationFrameTimes(
  durationSeconds: number,
  maxFrameCount: number = DEFAULT_MAX_FRAME_COUNT,
) {
  const duration = Math.max(durationSeconds, MIN_FRAME_TIME_SECONDS * 2);
  const frameCount = Math.max(3, Math.min(Math.round(maxFrameCount), 16));
  const anchors = [
    MIN_FRAME_TIME_SECONDS,
    duration / 2,
    Math.max(duration - MIN_FRAME_TIME_SECONDS, MIN_FRAME_TIME_SECONDS),
  ].map((value) => clampFrameTime(value, duration));
  const selection = new Set<number>(anchors);

  for (let index = 0; index < frameCount; index += 1) {
    if (selection.size >= frameCount) {
      break;
    }

    const fraction = (index + 0.5) / frameCount;
    selection.add(clampFrameTime(duration * fraction, duration));
  }

  return [...selection]
    .sort((left, right) => left - right)
    .slice(0, frameCount);
}

export function selectDistributedFrameTimes(
  candidateTimes: number[],
  durationSeconds: number,
  maxFrameCount: number = DEFAULT_MAX_FRAME_COUNT,
) {
  const normalizedCandidates = candidateTimes
    .filter((value) => Number.isFinite(value) && value >= 0)
    .map((value) => clampFrameTime(value, durationSeconds))
    .sort((left, right) => left - right);

  if (normalizedCandidates.length === 0) {
    return buildModerationFrameTimes(durationSeconds, maxFrameCount);
  }

  if (normalizedCandidates.length <= maxFrameCount) {
    return normalizedCandidates;
  }

  const selection = new Set<number>([
    normalizedCandidates[0]!,
    normalizedCandidates[Math.floor(normalizedCandidates.length / 2)]!,
    normalizedCandidates[normalizedCandidates.length - 1]!,
  ]);

  while (selection.size < maxFrameCount) {
    const desiredIndex =
      ((selection.size + 0.5) / maxFrameCount) * normalizedCandidates.length;
    const candidate =
      normalizedCandidates[
        Math.min(
          Math.max(Math.round(desiredIndex) - 1, 0),
          normalizedCandidates.length - 1,
        )
      ];

    if (candidate === undefined) {
      break;
    }

    selection.add(candidate);
  }

  return [...selection].sort((left, right) => left - right);
}

function clampFrameTime(value: number, durationSeconds: number) {
  return Math.max(
    MIN_FRAME_TIME_SECONDS,
    Math.min(
      value,
      Math.max(
        durationSeconds - MIN_FRAME_TIME_SECONDS,
        MIN_FRAME_TIME_SECONDS,
      ),
    ),
  );
}

function normalizeScore(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.min(value, 1));
}

function getHighestScore(
  categories: ModerationCategory[],
  keys: ReadonlySet<string>,
) {
  return categories.reduce((highest, category) => {
    if (!keys.has(category.key)) {
      return highest;
    }

    return Math.max(highest, category.score);
  }, 0);
}

function getCategoryScore(categories: ModerationCategory[], key: string) {
  return categories.find((category) => category.key === key)?.score ?? 0;
}

function compareCategoriesBySeverity(
  left: ModerationCategory,
  right: ModerationCategory,
) {
  if (right.score !== left.score) {
    return right.score - left.score;
  }

  if (left.flagged !== right.flagged) {
    return left.flagged ? -1 : 1;
  }

  return left.key.localeCompare(right.key);
}

function buildTranscriptExcerpt(transcript: string | null) {
  const normalized = normalizeTranscript(transcript);

  if (!normalized) {
    return null;
  }

  return normalized.length <= 180
    ? normalized
    : `${normalized.slice(0, 177)}...`;
}

function normalizeTranscript(transcript: string | null) {
  if (!transcript) {
    return null;
  }

  const normalized = transcript.trim().replace(/\s+/g, ' ');
  return normalized.length === 0 ? null : normalized;
}
