# Changes

## Feedback engine, carousel, first-comment + UTM (2026-12-17)

- **Closed-loop feedback engine** — new `src/lib/analytics.ts`
  (`scoreMetrics`, `fetchMetrics`, `rankTopPerformers`, `syncAnalytics`) and
  `netlify/functions/sync-analytics.ts` (weekly, Mondays 06:00 UTC, also in
  `netlify.toml`). Pulls engagement for published posts from Meta / LinkedIn /
  TikTok / X, scores saves > shares > comments > likes, saves top 5 winning
  patterns (`winning_patterns` table in `supabase/schema.sql`, plus
  `post_metrics`; storage methods `savePostMetrics` / `listWinningPatterns` /
  `saveWinningPatterns` in both Supabase and in-memory adapters).
  `ideaGenNode` receives `winningPatterns[]` (`src/agent/state.ts`,
  `src/agent/graph.ts`, `src/lib/services.ts` `generateDraft`) — Gemini prompt
  doubles down on winning hooks/pillars; mock boosts the winning pillar;
  fallback to past topics when none. Dashboard shows top 5
  (`GET /api/analytics`, "What is working — top performers").
  Unavailable metrics are recorded, never faked, never fatal.
- **5-slide carousel** — `mediaSpecNode` outputs slides
  (Cover → Problem → Insight → Solution → CTA) in both mock and Gemini paths
  (Gemini may omit them; then `deriveCarouselSlides` fills them in).
  `netlify/edge-functions/og-image.tsx` now renders `?slide=1..5&total=5&role=…&body=…`
  with a `1/5 · COVER` badge. Publishers use native carousels where supported
  (LinkedIn multi-image, Instagram CAROUSEL, Facebook multi-photo, X up to 4)
  with single-image fallback. Dashboard previews all 5 slides.
- **First-comment link** — `publishBundle` strips links from main copy
  (`stripLinks`) and posts a first comment/reply with the CTA on LinkedIn,
  Facebook, X and Instagram (where supported); failure recorded as
  `firstCommentError`, never fails the post. TikTok: no comment API, skipped.
- **Auto-UTM** — `src/lib/publishers/utm.ts` (`withUtm`, `utmUrlFor`,
  `firstCommentText`, `stripLinks`): `utm_source=<platform>&utm_medium=organic
  &utm_campaign=<pillar>_<idea-slug>`, existing params preserved, never duplicated.
- **UI / AI** — Contact + Privacy pages; Google Material Design 3
  (`#1a73e8`, Roboto/Google Sans) with TikTok Sans display stack in
  `src/app/globals.css` (stack only, no font file bundled/licensed); Google
  Gemini is the sole LLM (`src/agent/nodes.ts`, dev-only mock labelled
  "Dev mock — NOT Gemini").
- **Verification** — `scripts/selftest.ts` covers UTM, stripLinks, first-comment
  text, carousel slides/params/URLs, winning-pattern scoring/ranking/storage,
  `syncAnalytics` graceful skip with no tokens, and file/cron presence.
  `npm run typecheck`, `npm test`, `npm run build` all clean (see report).

## Caveats

- Analytics availability varies by platform/scope/tier (see README).
- `X_BEARER_TOKEN` (optional, metrics-only) is needed for X metrics.
- A pooled/aggregate verdict is per-platform metrics, not a joint simulation.

## Bug fixes (2026-12-17)
- Retries no longer repost to platforms that already succeeded.
- LinkedIn: current API version (LINKEDIN_VERSION override), commentary escaping.
- X: v2 media upload; reposts counted from `retweet_count`.
- Instagram: real permalink. Facebook: like/comment counts read from `summary`.
- Approve without a date now queues; Publish Now no longer exposes the bundle to the scheduler.
- Dashboard: local schedule times, multi-line list editing, unsaved edits kept.
- Contact/Privacy render per request so the saved contact email shows.
- Added `scripts/regression.ts` (mocked network), run by `npm test`.
- Data APIs require ADMIN_SECRET (closed in production without it).
- Scheduled work moved to background functions.
- Per-bundle publish lock, progress saved per platform, partial X threads not reposted.
- Native video upload for LinkedIn and X.
- Video rendering: HyperFrames (HTML + GSAP, headless Chrome) in GitHub Actions, started from the dashboard.
- Two video styles (explainer, demo), voiceover (Gemini TTS) with scene lengths following the voice, synthesized music and sound effects.
- Render trigger authenticates as a GitHub App (no expiring token).
- Motion tuned to LottieFiles motion-design-skill (personality per film, MD3 easing, capped stagger, staged hero cards).
- UI redesigned with the unslop skill: quiet graphite chrome, no gradients, glows or uppercase labels, status dots, readable video storyboard.
