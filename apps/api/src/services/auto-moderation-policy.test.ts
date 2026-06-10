import { describe, expect, it } from 'vitest';

import {
  aggregateTranscriptModeration,
  aggregateVisualModeration,
  buildModerationFrameTimes,
  combineModerationSummaries,
} from '@circle/shared/auto-moderation';
import {
  AUTO_MODERATION_POLICY_FIXTURES,
  runModerationPolicyFixture,
} from '@circle/shared/auto-moderation-fixtures';

describe('auto moderation policy', () => {
  it('escalates multi-frame severe visual evidence to red', () => {
    const summary = aggregateVisualModeration({
      frames: [
        {
          actualTimeSeconds: null,
          categories: [
            { flagged: true, key: 'sexual', score: 0.94 },
            { flagged: false, key: 'violence', score: 0.02 },
          ],
          requestedTimeSeconds: 1,
          thumbnailUrl: 'https://image.example/frame-1.jpg',
        },
        {
          actualTimeSeconds: null,
          categories: [
            { flagged: true, key: 'sexual', score: 0.91 },
            { flagged: false, key: 'violence', score: 0.03 },
          ],
          requestedTimeSeconds: 8,
          thumbnailUrl: 'https://image.example/frame-2.jpg',
        },
      ],
      reviewedAt: '2026-04-22T00:00:00.000Z',
      vendor: 'openai',
    });

    expect(summary.outcome).toBe('red');
    expect(summary.flaggedFrameCount).toBe(2);
    expect(summary.evidenceFrames).toHaveLength(2);
  });

  it('routes threatening transcript signals to manual review', () => {
    const transcript = aggregateTranscriptModeration({
      categories: [
        { flagged: true, key: 'harassment/threatening', score: 0.78 },
      ],
      reviewedAt: '2026-04-22T00:00:00.000Z',
      transcript: 'I will find you after school.',
      vendor: 'openai',
    });
    const risk = combineModerationSummaries({
      transcript,
      visual: aggregateVisualModeration({
        frames: [
          {
            actualTimeSeconds: null,
            categories: [],
            requestedTimeSeconds: 2,
            thumbnailUrl: 'https://image.example/frame-safe.jpg',
          },
        ],
        reviewedAt: '2026-04-22T00:00:00.000Z',
        vendor: 'openai',
      }),
    });

    expect(transcript.outcome).toBe('gray');
    expect(risk.outcome).toBe('gray');
    expect(risk.reasons).toContain(
      'transcript_review_required:harassment/threatening',
    );
  });

  it('routes unavailable enabled transcript checks to manual review even when visuals are clear', () => {
    const transcript = aggregateTranscriptModeration({
      reviewedAt: '2026-04-22T00:00:00.000Z',
      skippedReason: 'transcript_daily_budget_exhausted',
      vendor: 'none',
    });
    const risk = combineModerationSummaries({
      transcript,
      visual: aggregateVisualModeration({
        frames: [
          {
            actualTimeSeconds: null,
            categories: [],
            requestedTimeSeconds: 2,
            thumbnailUrl: 'https://image.example/frame-safe.jpg',
          },
        ],
        reviewedAt: '2026-04-22T00:00:00.000Z',
        vendor: 'openai',
      }),
    });

    expect(transcript.status).toBe('skipped');
    expect(risk.outcome).toBe('gray');
    expect(risk.reasons).toContain('transcript_daily_budget_exhausted');
    expect(risk.reasons).not.toContain('all_signals_clear');
  });

  it('keeps early, middle, and late frame anchors in the fallback sampler', () => {
    const frameTimes = buildModerationFrameTimes(15, 6);

    expect(frameTimes).toHaveLength(6);
    expect(frameTimes[0]).toBeCloseTo(0.25, 3);
    expect(frameTimes).toContain(7.5);
    expect(frameTimes[frameTimes.length - 1]).toBeCloseTo(14.75, 3);
  });

  it.each(AUTO_MODERATION_POLICY_FIXTURES)(
    'matches labeled fixture: $id',
    (fixture) => {
      const result = runModerationPolicyFixture(fixture);

      expect(fixture.safeForRepository).toBe(true);
      expect(result.visual.outcome).toBe(fixture.expected.visualOutcome);
      expect(result.transcript.outcome).toBe(
        fixture.expected.transcriptOutcome,
      );
      expect(result.risk.outcome).toBe(fixture.expected.finalOutcome);
      expect(result.preflightDecision).toBe(fixture.expected.preflightDecision);
    },
  );
});
