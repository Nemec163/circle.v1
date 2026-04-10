# Circle v1 Attention Stack Research

Date: 2026-04-10

Method:
- Research run in NotebookLM notebook `0134197a-82aa-4718-9210-ab097189a73c`.
- Source set combined Circle local architecture with 2024-2026 platform material from TikTok, Instagram, YouTube Shorts, Snapchat, FanDuel, PrizePicks, DraftKings, and Coin Master.

## Executive Take

The strongest current attention systems are not one thing. They are stacks.

The repeating pattern across short-video leaders is:
- low-friction creation
- explicit creator feedback
- fast response loops to content
- subculture clustering
- lightweight control over the feed

The repeating pattern across gambling and gambling-adjacent apps is:
- daily habit anchors
- completion systems
- instant feedback on choices
- collaborative play

The parts worth borrowing for Circle are the non-predatory ones:
- soft streaks
- progress and completion
- collaborative participation
- immediate state feedback

The parts to reject are the addiction-heavy ones:
- variable reward spins
- near-miss loops
- loss-aversion defense mechanics
- impossible jackpot streaks

## Launch Now

- Creator truth loop. Product: make `/upload/[id]` and `/uploads` the emotional center of creation, with explicit `Uploading`, `Processing`, `Under review`, `Published`, and `Failed` states plus a push/inbox event when a video becomes public. Trigger: every upload state change. Metric: time-to-next-upload and upload recovery rate.
- Session feed steering. Product: add `Not interested`, `Hide this type`, and a fast negative signal on early swipe-away so the session feed adapts immediately without needing a social graph. Trigger: explicit hide tap or sub-2-second bounce. Metric: feed skip rate, session length, and repeat session rate.
- Soft daily streak. Product: count a day as complete when the user watches at least one circle or publishes one circle; do not use escalating jackpots or harsh resets. Trigger: first qualified action of the day. Metric: D1, D7, and streak participation rate.
- Lightweight viewing missions. Product: finite, non-random goals such as `watch 10 circles`, `publish 1 circle`, or `come back after your video goes live`, rewarded with status/badge/progress rather than currency. Trigger: milestone completion. Metric: videos viewed per session and publish conversion.
- Seeded prompt-of-day or vibe-of-day. Product: one daily theme or recording prompt to compress creation effort and cluster the random feed around a recognizable cultural hook. Trigger: first open of the day and post-watch CTA. Metric: prompt participation rate and share of uploads attached to the active prompt.

## Beta Later

- Pass-the-circle chains. Product: a lightweight async chain where one user starts a circle and others append one short response clip. Trigger: `Add your piece` CTA on eligible videos. Metric: chain completion rate and average chain depth.
- Reply/remix from an existing circle. Product: make every video a starting point for another one, but keep capture simple and avoid a heavy editing surface in v1. Trigger: tap `Reply` or `Remix`. Metric: reply creation rate.
- Collection system for vibes. Product: users discover and complete simple sets of themes, prompts, or aesthetics by watching or posting into them. Trigger: watch/post completion in a tagged cluster. Metric: collection completion rate and return frequency.
- Claimed-profile perks. Product: preserve anonymous default, then later offer claimable identity with non-exploitative perks such as faster creator notifications, saved history, or better profile surfaces. Trigger: voluntary `Claim profile`. Metric: anon-to-claimed conversion.
- Rich creator milestone notifications. Product: inbox/push events for `Your circle is live`, `Your first 10 views`, `Your first reply`, `Your prompt is trending`. Trigger: milestone events. Metric: notification open rate and creator reactivation.

## Avoid

- Variable reward wheels, loot boxes, and random jackpots.
- Near-miss mechanics designed to simulate almost-winning.
- Streak systems with severe punishment for breaking a chain.
- Social sabotage mechanics where users can steal, attack, or destroy another user's progress.
- Group mechanics that depend on peer pressure, payout boosts, or financial obligation.
- Heavy editing, on-device FFmpeg, or complex creator tooling that breaks the MVP simplicity rule.

## Product Thesis

Circle should not try to out-TikTok TikTok on algorithmic sophistication or out-casino casino apps on compulsion.

The better wedge is:
- radically low-friction recording
- radically honest creator feedback
- a random feed that learns fast from lightweight session signals
- a few soft progress loops that increase return behavior without crossing into predatory design

The north-star hypothesis is:

If Circle makes anonymous creation feel safe and immediately acknowledged, creators will post more often than they would in identity-heavy social apps, and that creation frequency will do more for attention than any manipulative reward loop.

## Source Set

- [docs/mobile-mvp-architecture.md](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/docs/mobile-mvp-architecture.md)
- [TikTok Trending Summer 2025 and New Ways to Shape Your Feed](https://newsroom.tiktok.com/tiktok-trending-summer-2025-and-new-ways-to-shape-your-feed?lang=en-GB)
- [TikTok's New Features to Help You Control Your Scroll](https://newsroom.tiktok.com/tiktoks-new-features-to-help-you-control-your-scroll)
- [TikTok Stitch](https://newsroom.tiktok.com/stitch)
- [Instagram Creator Education: Best Practices](https://creators.instagram.com/best-practices/)
- [New creation tools coming to YouTube Shorts](https://blog.youtube/news-and-events/new-creation-tools-youtube-shorts-2025/)
- [YouTube Shorts introduces new creation tools](https://blog.youtube/news-and-events/new-shorts-creation-tools-2025/)
- [Reimagine: A new AI-powered Remix tool in YouTube Shorts](https://blog.youtube/news-and-events/reimagine-new-ai-powered-remix-tool-youtube-shorts/)
- [What are Instant Streaks?](https://help.snapchat.com/hc/en-us/articles/33297350633108-What-are-Instant-Streaks)
- [Snapchat Introduces New, Unified Monetization Program for Creators](https://newsroom.snap.com/snapchat-new-creator-monetization)
- [Snapchat Launches Creator Subscriptions](https://newsroom.snap.com/snapchat-launches-creator-subscriptions)
- [DraftKings Dynamic Odds for Same Game Parlay](https://support.draftkings.com/dk/en-us/how-do-i-use-the-dynamic-odds-feature-to-place-a-same-game-parlay?id=kb_article_view&sysparm_article=KB0010822)
- [PrizePicks Launches Streak](https://www.prizepicks.com/press-news/prizepicks-launches-new-free-to-play-contest-streak)
- [FanDuel Pass The Leg](https://fanduel.com/about/news/fanduel-introduces-pass-the-leg-the-first-in-app-collaborative-parlay-experience)
- [Coin Master App Store page](https://apps.apple.com/zm/app/coin-master/id406889139)
