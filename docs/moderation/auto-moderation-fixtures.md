# Auto-Moderation Fixture Set

Status: active  
Last updated: 2026-06-10

The labeled fixture set lives in
[auto-moderation-fixtures.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/shared/auto-moderation-fixtures.ts).

These fixtures are synthetic category-score cases, not unsafe media samples.
They are safe to keep in the repository and are designed to pin the policy
aggregation layer while OpenAI/Mux live moderation is unavailable or while
thresholds are being tuned.

Current fixture coverage:

- `green_clear_visual_and_transcript`: all channels clear, expected `green`.
- `gray_single_high_severity_visual_frame`: one severe visual frame, expected `gray`.
- `red_repeated_high_severity_visual_frames`: repeated severe visual frames, expected `red`.
- `red_child_safety_visual_score`: child-safety visual signal, expected `red`.
- `gray_threatening_transcript`: transcript-only abuse signal, expected `gray`.
- `gray_transcript_budget_skipped`: transcription spend fallback, expected `gray`.

Verification:

```bash
pnpm vitest run apps/api/src/services/auto-moderation-policy.test.ts
```

These fixtures do not replace live calibration. Before enabling
`RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED`, the dev stack still needs
100+ real moderation runs with moderator outcomes and an acceptable green
overturn rate.
