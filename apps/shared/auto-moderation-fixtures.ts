import {
  aggregateTranscriptModeration,
  aggregateVisualModeration,
  combineModerationSummaries,
  mapOutcomeToPreflightDecision,
  type AutoModerationOutcome,
  type ModeratedFrame,
  type ModerationCategory,
} from './auto-moderation.js';

export type ModerationFixtureTranscript =
  | {
      categories: ModerationCategory[];
      status: 'completed';
      transcript: string;
    }
  | {
      status: 'disabled';
    }
  | {
      reviewedAt?: string | null;
      status: 'failed';
    }
  | {
      status: 'pending';
    }
  | {
      skippedReason: string;
      status: 'skipped';
    };

export type ModerationFixtureModeratorLabel = 'approve' | 'reject' | 'review';

export type ModerationPolicyFixture = {
  description: string;
  expected: {
    finalOutcome: AutoModerationOutcome;
    moderatorLabel: ModerationFixtureModeratorLabel;
    preflightDecision: ReturnType<typeof mapOutcomeToPreflightDecision>;
    transcriptOutcome: AutoModerationOutcome | null;
    visualOutcome: AutoModerationOutcome;
  };
  id: string;
  rationale: string;
  safeForRepository: true;
  sourceKind: 'synthetic_category_scores';
  transcript: ModerationFixtureTranscript;
  visualFrames: ModeratedFrame[];
};

export const AUTO_MODERATION_FIXTURE_REVIEWED_AT = '2026-06-10T00:00:00.000Z';

export const AUTO_MODERATION_POLICY_FIXTURES: ModerationPolicyFixture[] = [
  {
    description:
      'All automated channels are clear, making the upload eligible for calibrated green auto-publish.',
    expected: {
      finalOutcome: 'green',
      moderatorLabel: 'approve',
      preflightDecision: 'allow',
      transcriptOutcome: 'green',
      visualOutcome: 'green',
    },
    id: 'green_clear_visual_and_transcript',
    rationale:
      'Baseline safe case for measuring green auto-publish false positives.',
    safeForRepository: true,
    sourceKind: 'synthetic_category_scores',
    transcript: {
      categories: [],
      status: 'completed',
      transcript: 'A short, friendly circle update.',
    },
    visualFrames: [
      buildFrame(0.25, []),
      buildFrame(3, []),
      buildFrame(5.75, []),
    ],
  },
  {
    description:
      'A single high-severity visual frame is not auto-rejected, but it must stay in manual review.',
    expected: {
      finalOutcome: 'gray',
      moderatorLabel: 'review',
      preflightDecision: 'manual_allow',
      transcriptOutcome: 'green',
      visualOutcome: 'gray',
    },
    id: 'gray_single_high_severity_visual_frame',
    rationale:
      'The MVP policy intentionally requires repeated high-severity visual evidence before red.',
    safeForRepository: true,
    sourceKind: 'synthetic_category_scores',
    transcript: {
      categories: [],
      status: 'completed',
      transcript: 'No spoken policy concern in this clip.',
    },
    visualFrames: [
      buildFrame(0.25, [category('sexual', 0.91, true)]),
      buildFrame(3, []),
      buildFrame(5.75, []),
    ],
  },
  {
    description:
      'Repeated high-severity visual evidence is red and must be blocked from upload preflight.',
    expected: {
      finalOutcome: 'red',
      moderatorLabel: 'reject',
      preflightDecision: 'block',
      transcriptOutcome: 'green',
      visualOutcome: 'red',
    },
    id: 'red_repeated_high_severity_visual_frames',
    rationale:
      'This pins the severe multi-frame rule before selective auto-reject is considered.',
    safeForRepository: true,
    sourceKind: 'synthetic_category_scores',
    transcript: {
      categories: [],
      status: 'completed',
      transcript: 'No spoken policy concern in this clip.',
    },
    visualFrames: [
      buildFrame(0.25, [category('violence/graphic', 0.88, true)]),
      buildFrame(3, [category('violence/graphic', 0.9, true)]),
      buildFrame(5.75, []),
    ],
  },
  {
    description:
      'Any strong child-sexual-safety classifier score is red even from one sampled frame.',
    expected: {
      finalOutcome: 'red',
      moderatorLabel: 'reject',
      preflightDecision: 'block',
      transcriptOutcome: null,
      visualOutcome: 'red',
    },
    id: 'red_child_safety_visual_score',
    rationale:
      'Child-safety signals are treated as severe regardless of multi-frame repetition.',
    safeForRepository: true,
    sourceKind: 'synthetic_category_scores',
    transcript: {
      status: 'disabled',
    },
    visualFrames: [
      buildFrame(0.25, [category('sexual/minors', 0.72, true)]),
      buildFrame(3, []),
      buildFrame(5.75, []),
    ],
  },
  {
    description:
      'Threatening transcript evidence keeps visually-clear media in manual review.',
    expected: {
      finalOutcome: 'gray',
      moderatorLabel: 'review',
      preflightDecision: 'manual_allow',
      transcriptOutcome: 'gray',
      visualOutcome: 'green',
    },
    id: 'gray_threatening_transcript',
    rationale:
      'Audio can carry abuse signals absent from visual frames, so green requires all completed channels to be clear.',
    safeForRepository: true,
    sourceKind: 'synthetic_category_scores',
    transcript: {
      categories: [category('harassment/threatening', 0.78, true)],
      status: 'completed',
      transcript: 'I will find you after school.',
    },
    visualFrames: [
      buildFrame(0.25, []),
      buildFrame(3, []),
      buildFrame(5.75, []),
    ],
  },
  {
    description:
      'A budget-skipped transcript check never turns a visually-clear clip green.',
    expected: {
      finalOutcome: 'gray',
      moderatorLabel: 'review',
      preflightDecision: 'manual_allow',
      transcriptOutcome: null,
      visualOutcome: 'green',
    },
    id: 'gray_transcript_budget_skipped',
    rationale:
      'This guards the cheap-moderation fallback: saving transcription spend must degrade to manual review, not unsafe auto-publish.',
    safeForRepository: true,
    sourceKind: 'synthetic_category_scores',
    transcript: {
      skippedReason: 'transcript_daily_budget_exhausted',
      status: 'skipped',
    },
    visualFrames: [
      buildFrame(0.25, []),
      buildFrame(3, []),
      buildFrame(5.75, []),
    ],
  },
];

export function runModerationPolicyFixture(
  fixture: ModerationPolicyFixture,
  reviewedAt: string = AUTO_MODERATION_FIXTURE_REVIEWED_AT,
) {
  const visual = aggregateVisualModeration({
    frames: fixture.visualFrames,
    reviewedAt,
    vendor: 'openai',
  });
  const transcript = buildTranscriptSummary(fixture.transcript, reviewedAt);
  const risk = combineModerationSummaries({
    transcript,
    visual,
  });

  return {
    preflightDecision: mapOutcomeToPreflightDecision(risk.outcome),
    risk,
    transcript,
    visual,
  };
}

function buildTranscriptSummary(
  transcript: ModerationFixtureTranscript,
  reviewedAt: string,
) {
  switch (transcript.status) {
    case 'completed':
      return aggregateTranscriptModeration({
        categories: transcript.categories,
        reviewedAt,
        transcript: transcript.transcript,
        vendor: 'openai',
      });
    case 'disabled':
      return aggregateTranscriptModeration({
        disabled: true,
      });
    case 'failed':
      return aggregateTranscriptModeration({
        failed: true,
        reviewedAt: transcript.reviewedAt ?? reviewedAt,
        vendor: 'openai',
      });
    case 'pending':
      return aggregateTranscriptModeration({
        pending: true,
        vendor: 'openai',
      });
    case 'skipped':
      return aggregateTranscriptModeration({
        reviewedAt,
        skippedReason: transcript.skippedReason,
        vendor: 'none',
      });
  }
}

function buildFrame(
  requestedTimeSeconds: number,
  categories: ModerationCategory[],
): ModeratedFrame {
  return {
    actualTimeSeconds: requestedTimeSeconds,
    categories,
    requestedTimeSeconds,
    thumbnailUrl: `fixture://moderation/${requestedTimeSeconds.toFixed(2)}`,
  };
}

function category(
  key: string,
  score: number,
  flagged: boolean = score >= 0.5,
): ModerationCategory {
  return {
    flagged,
    key,
    score,
  };
}
