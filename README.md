# SaaS Content Autopilot

Autonomous organic SaaS marketing content for **LinkedIn, Instagram, Facebook Page,
TikTok and X** — deployed entirely on **Netlify** (Next.js App Router + Netlify Scheduled
Functions + a Netlify Edge Function). No Dockerfile, no container workers, no Postiz or
other scheduling SaaS, no FFmpeg/headless browsers.

**The only input is your SaaS profile** (name, tagline, description, target audience,
pain points, features, tone of voice, brand hex colours, CTA URL). No RSS feeds,
scrapers or changelog URLs.

## AI — Google Gemini (the only AI model)

All drafting in this app is done by **Google Gemini** via `@langchain/google-genai`
(`GEMINI_API_KEY`, `GEMINI_MODEL`, default `gemini-2.5-flash`). No other LLM provider
is imported or used anywhere in the codebase — see the header comment in
`src/agent/nodes.ts`. Without a Gemini key, a deterministic **dev-only mock**
generator runs instead; it is labelled “Dev mock — NOT Gemini” in the dashboard
and is never presented as Gemini. Set a real key for production.

## Pages

- `/` — dashboard (profile settings, Generate, draft review queue).
- `/contact` — contact form. The address shown is the SaaS profile’s optional
  `contactEmail` (editable in the dashboard), falling back to the optional
  `CONTACT_EMAIL` env var. If neither is set, the page says so plainly and the
  form is disabled — no placeholder/fake address is ever shown. Submitting opens
  your own email client (mailto); the app does not store contact-form messages.
- `/privacy` — privacy policy written to match what the code actually does
  (Supabase/in-memory storage, Gemini processing, official platform APIs, no
  data selling, no trackers, nothing published without approval).

## UI — Google Material Design 3 + TikTok-style display type

The dashboard follows **Google Material Design 3** (light theme): clean white
surfaces on `#f8f9fa`, Google blue `#1a73e8` primary, pill-shaped filled buttons,
16px cards with soft elevation, outlined text fields, Roboto / Google Sans body
text (`src/app/globals.css`).

Headings and display text use a TikTok-style stack: `"TikTok Sans"` first, then
`"Proxima Nova"`, then Roboto/system sans. **No TikTok font file is bundled,
downloaded or licensed here** — the stack simply prefers TikTok Sans if it is
already installed on the viewer’s device, and falls back cleanly to Proxima
Nova / Roboto otherwise. If you want the font guaranteed on every device, add a
properly licensed TikTok Sans webfont to the project yourself and update this
section.

## How it works

```
Weekdays 09:00 UTC   netlify/functions/curate-and-draft.ts
                     └─ LangGraph + Gemini: 5 ideas (rotating pillars, scored,
                        past topics avoided, winning patterns from the weekly
                        analytics sync) → writer → critic (rewrite loop, max 2)
                        → Satori image props + 5-slide carousel + video script
                     └─ saved as pending_approval (+ optional video-render webhook,
                        Slack/Discord approval notification)
Dashboard            edit copy, preview all 5 carousel slides, attach an optional
                     videoUrl, toggle platforms, pick a schedule, Approve or Publish Now
Every 15 minutes     netlify/functions/publish-scheduled.ts
                     └─ approved + due bundles → direct official platform APIs
                        (Promise.allSettled: one failure never blocks the others)
                     └─ main post is link-free; a first comment/reply with the
                        UTM-tagged CTA link follows on LinkedIn/Facebook/X/IG
                     └─ status: published / partial_failed / failed (+ retry count,
                        per-platform post IDs/URLs/errors, first-comment IDs/errors)
Mondays 06:00 UTC    netlify/functions/sync-analytics.ts (closed-loop feedback)
                     └─ pulls likes/comments/shares/saves for published posts,
                        saves raw metrics + top 5 performers to Supabase
                     └─ next ideaGenNode run doubles down on those winning patterns
GET /og-image        Edge Function (Satori via og_edge):
                     ?format=landscape 1200×630 · square 1080×1080 · vertical 1080×1920
                     ?slide=1..5&role=cover|problem|insight|solution|cta for carousel slides
```

### Closed-loop performance feedback (growth engine)

`src/lib/analytics.ts` + `netlify/functions/sync-analytics.ts` (weekly, Monday
06:00 UTC) pull engagement for published posts and rank the top 5 by weighted
score (likes ×1, comments ×3, shares ×4, saves ×5, views ×0.01). Those
`winningPatterns[]` are passed into `ideaGenNode`, and Gemini is prompted to
double down on the winning hooks, pain points and pillars (varying the angle,
never copying a title verbatim). The dashboard has a “What is working — top
performers” section. Metrics that a platform/token cannot return are skipped
gracefully (recorded as unavailable) — never invented. See “Honest caveats”.

### Multi-slide carousels

`mediaSpecNode` outputs a 5-slide carousel (Cover Hook → Problem → Insight →
Solution → CTA). The Satori Edge Function renders each slide on the fly
(`?slide=1..5`). Publishers use native carousels where supported: LinkedIn
multi-image (up to 5 slides), Instagram CAROUSEL container (up to 10), Facebook
multi-photo (unpublished uploads + one feed post), X up to 4 images on the
first tweet. TikTok is video-only and ignores slides. Any carousel failure
falls back to a single image — the post itself never fails for a slide.

### First-comment CTA link (no link in the main post)

Main-post copy is link-free (URLs are stripped at publish time, and the writer
is instructed not to include them): external links hurt organic reach, and on X
they raise API cost. After a post succeeds, a first comment/reply with the
UTM-tagged CTA link is posted on LinkedIn, Facebook, X (reply to the thread)
and Instagram (where `instagram_manage_comments` is granted). A first-comment
failure is recorded on the publish result and shown in the dashboard — it never
fails the post.

### Auto-UTM tracking

`src/lib/publishers/utm.ts` appends
`?utm_source=<platform>&utm_medium=organic&utm_campaign=<pillar>_<idea-slug>`
to the CTA URL (existing query params preserved). The first comment is the only
place the link appears, so analytics can attribute signups to a platform +
pillar, not just likes.

Video is **not rendered here**: each bundle carries a generated script/storyboard JSON.
Plug in a clip by pasting a public HTTPS `.mp4` URL in the dashboard, or set
`VIDEO_RENDER_WEBHOOK_URL` and have your external renderer call back with the URL.
TikTok (and Instagram Reels) publish that URL; without one, TikTok is skipped gracefully.

Without `GEMINI_API_KEY` a deterministic **mock** generator is used (labelled in the UI),
and without Supabase env vars storage falls back to **in-memory** — so it runs locally
out of the box. Use Gemini + Supabase in production.

## Local testing

```bash
npm install
cp .env.example .env        # fill in what you have; everything is optional locally
npm run typecheck
npm test                    # offline self-test: mock agent, storage, publisher helpers
npx netlify dev             # dashboard + functions + edge function together
# or: npm run dev           # dashboard only (no cron/edge image route)
```

Open the dashboard, save your SaaS profile, click **Generate New Idea & Drafts Now**,
review/edit, approve with a schedule (or Publish Now). To trigger the scheduled
functions manually under `netlify dev`, POST to
`/.netlify/functions/curate-and-draft` and `/.netlify/functions/publish-scheduled`.

## Deploy to Netlify

1. Push this repo to Git and import it in Netlify (build command and publish dir are in
   `netlify.toml`; the Next.js plugin is declared there too).
2. In Supabase, run `supabase/schema.sql` in the SQL editor.
3. Set the environment variables below in Netlify → Site settings → Environment variables.
   Set `SITE_URL` to your deployed origin (needed so Instagram/LinkedIn/X can fetch the
   Satori image) and `ADMIN_SECRET` to protect the dashboard mutation APIs
   (the dashboard sends it as the `x-admin-secret` header; enter it in the profile panel).
4. Deploy. Cron schedules (`curate-and-draft` weekdays 09:00 UTC, `publish-scheduled`
   every 15 min, `sync-analytics` weekly Monday 06:00 UTC) register automatically
   from `netlify.toml` / function config.

## Upgrading and required settings

- Run `supabase/schema.sql` again (it adds `publish_locks`).
- `ADMIN_SECRET` is required in production.
- Scheduled functions only start the `*-background` functions, which do the work.
  Check that your Netlify plan includes background functions.

## Video rendering (GitHub Actions + HyperFrames)

The dashboard's **Render video** button starts `.github/workflows/render-video.yml`, which builds an HTML/GSAP
composition from the draft (`src/video/composition.ts`), renders it with [HyperFrames](https://hyperframes.heygen.com)
(headless Chrome + FFmpeg), uploads the MP4 to the public `videos` Supabase bucket and sets the draft's `videoUrl`.

1. Push this project to a GitHub repo.
2. Repo secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `GEMINI_API_KEY` (voiceover). Optional repo variables:
   `VIDEO_FORMAT`, `VIDEO_STYLE` (`explainer` or `demo`; default alternates per draft), `GEMINI_VOICE`, `GEMINI_TTS_MODEL`, `VIDEO_VOICEOVER=off`.
   Audio: the voice (Gemini TTS) reads the script, scene lengths follow it, and an original synthesized music bed plus
   sound effects are timed to the same plan (`src/video/plan.ts`); music ducks under the voice. No third-party music is used.
3. In Netlify set `GITHUB_REPO`, `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` (a GitHub App installed on the repo with
   "Contents: read and write"; its tokens are minted per request, so nothing expires). `GITHUB_TOKEN` still works as a fallback.
4. Preview locally: `npx tsx scripts/sample-video.ts ./out` (needs Chrome and FFmpeg).

### Motion principles

Both films follow LottieFiles' [motion-design-skill](https://github.com/LottieFiles/motion-design-skill) (MIT): one personality
per film (explainer = Energetic, demo = Premium), decelerating entrances and accelerating exits (Material 3 curves),
hero text stagger capped near 0.6 s, no movement over a third of the screen, scenes that move as well as fade, earlier
cards stepping back to stage the newest one, and ambient + secondary motion layers. Tune timings in `src/video/*.ts`.

### UI design

The dashboard follows the [unslop](https://github.com/heydamir/unslop) skill by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)),
CC BY 4.0: one graphite neutral ramp, one accent (Google blue), TikTok Sans for headings, weights 400 to 600, no gradients or
glows, a status dot as the only repeated detail, figures in mono. The direction is written at the top of `src/app/globals.css`.

## Environment variables

No new env vars for the four growth features — the weekly sync reuses the
existing platform tokens. See `.env.example` for the full list: `GEMINI_API_KEY`, `GEMINI_MODEL`,
`CONTACT_EMAIL` (optional fallback for the Contact page),
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`, `ADMIN_SECRET`,
`VIDEO_RENDER_WEBHOOK_URL`, `APPROVAL_WEBHOOK_URL` (Slack/Discord incoming webhook),
`LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN`, `META_PAGE_ID`,
`META_PAGE_ACCESS_TOKEN`, `META_GRAPH_VERSION`, `IG_USER_ID`, `TIKTOK_ACCESS_TOKEN`,
`TIKTOK_PRIVACY_LEVEL`, `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`.

## Getting platform tokens (official APIs only)

- **Gemini** — Google AI Studio → create API key → `GEMINI_API_KEY`.
- **Supabase** — Project settings → API → project URL + `service_role` key (server-side only).
- **LinkedIn** — Create an app at linkedin.com/developers, request the
  *Share on LinkedIn* / *Sign In with LinkedIn* products, complete OAuth for the
  `w_member_social` scope (posting as a person) or `w_organization_social` (Page, needs
  organisation admin + app review). `LINKEDIN_AUTHOR_URN` is `urn:li:person:{id}` or
  `urn:li:organization:{id}`. Access tokens expire (~60 days) — refresh/re-issue as needed.
- **Facebook Page + Instagram** — Create a Meta app (developers.facebook.com), add the
  Facebook Login / Instagram Graph API products. You need a Facebook Page and an
  Instagram **Business/Creator** account linked to it. Generate a Page access token with
  `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`,
  `instagram_content_publish` (Graph API Explorer or your own OAuth flow; use a
  long-lived token). `META_PAGE_ID` is the Page ID, `IG_USER_ID` is the Instagram
  business account ID (`GET /{page-id}?fields=instagram_business_account`).
  Posting to your **own** Page/IG usually works with standard access; posting for
  others requires Meta app review + business verification.
- **TikTok** — Register at developers.tiktok.com, add the **Content Posting API**
  (`video.publish` scope), complete OAuth for the creator account. **Unaudited apps can
  only post private (`SELF_ONLY`) videos** — submit the app for TikTok audit to publish
  publicly, then set `TIKTOK_PRIVACY_LEVEL=PUBLIC_TO_EVERYONE`. Pull-from-URL also
  requires verifying ownership of the video URL's domain in the TikTok developer portal.
- **X** — Create a project/app at developer.x.com with **Read and Write** permissions,
  generate the API key/secret and access token/secret for the posting account
  (OAuth 1.0a user context is used for both tweets and media upload). Posting requires
  a paid X API tier; media upload uses the v2 upload endpoints.

## Project structure

```
src/lib/saas-profile.ts        Zod SaaSProfile + default (the only input)
src/lib/content-bundle.ts      Zod bundle/idea/drafts/image/video/carousel/metrics schemas
src/lib/storage.ts             Repository interface: Supabase + in-memory fallback
src/lib/analytics.ts           Closed-loop feedback: score/rank/fetch metrics, weekly sync
src/lib/services.ts            generateDraft / publishBundleById / publishDue + webhooks
src/lib/publishers/            linkedin · facebook · instagram · tiktok · x (+ types, index, utm)
src/agent/                     LangGraph state, nodes (idea/writer/critic/media), graph
netlify/functions/             curate-and-draft (cron), publish-scheduled (cron */15), sync-analytics (cron weekly Mon 06:00 UTC)
netlify/edge-functions/        og-image.tsx (Satori, 3 formats, ?slide=1..5 carousel)
src/app/                       Dashboard + API routes (profile, bundles, generate, publish, analytics)
src/app/contact/               Contact page (mailto form, profile CONTACT_EMAIL)
src/app/privacy/               Privacy Policy page (matches actual data handling)
supabase/schema.sql            Tables for profile + bundles + post_metrics + winning_patterns (RLS on, service-role only)
scripts/selftest.ts            Offline verification
```

## Honest caveats

- **Analytics metrics are partial by platform:** X public metrics work via the
  v2 tweet lookup; Meta returns likes/comments/shares for Page posts and
  like/comments counts for IG media (saves are not exposed); LinkedIn like/
  comment totals come from the socialActions endpoints (shares not exposed);
  TikTok's video query needs a real video id (not the `publish_id`) and extra
  approval, so TikTok metrics are usually unavailable and are skipped, never
  faked. A platform with no metrics simply never enters the top-5.
- **Carousels:** LinkedIn multi-image is not a swipeable document carousel
  (that needs a PDF/document upload); IG carousels need each child container to
  reach FINISHED; X caps at 4 images; Facebook multi-photo needs unpublished
  uploads first. Every carousel path falls back to a single image on error.
- **First comments:** LinkedIn comment needs the post URN and the social
  scopes; Instagram comments need `instagram_manage_comments` (not granted on
  every app); TikTok has no first-comment API and is skipped. A failed first
  comment never fails the post.
- **UTM:** UTM params are only on the first-comment link (and in bio links you
  set yourself) — main-post copy carries no URL by design.
- Platform approvals are the long pole: TikTok audit for public posts, Meta review for
  posting beyond your own assets, LinkedIn organisation posting, paid X tier.
- Tokens expire (LinkedIn/Meta/TikTok). This app surfaces per-platform errors in the
  dashboard; rotate tokens in Netlify env vars when they lapse.
- In-memory storage loses data on cold start — only for local/dev.
- AI copy still needs your approval step (by design): nothing publishes without it.

## Closed-loop feedback engine (self-improving)

`netlify/functions/sync-analytics.ts` runs **weekly, Mondays 06:00 UTC**
(also in `netlify.toml`). It pulls likes / comments / shares / saves / views for
published posts via the official Meta, LinkedIn, TikTok and X APIs, scores them
(likes ×1, comments ×3, shares ×4, saves ×5, views ×0.01), and saves the **top 5**
as winning patterns in Supabase (`winning_patterns` table, see `supabase/schema.sql`;
in-memory fallback locally). The next `ideaGenNode` run receives them as
`winningPatterns[]` and Gemini doubles down on those hooks, pillars and pain
points instead of guessing. With no winners yet, idea generation falls back to
the profile + past topics. The dashboard shows the top 5 under
"What is working — top performers" (`GET /api/analytics`).

**Honest limits:** a platform/token that cannot return metrics is recorded
`unavailable` and skipped — never faked as zero, never fatal. LinkedIn shares
are not exposed by a public read endpoint; TikTok needs a real video id and
extra approval; X metrics need `X_BEARER_TOKEN` (optional, metrics-only).

## Multi-slide carousel (5 slides)

`mediaSpecNode` outputs a 5-slide carousel (Cover Hook → Problem → Insight →
Solution → CTA) on every bundle, stored in `imageSpec.slides`. The Satori Edge
Function renders each slide on the fly: `/og-image?format=square&slide=3&role=insight&title=…&body=…`
(`?slide=1..5`, `?total=5`). Publishers use native carousels where supported
(LinkedIn multi-image up to 5, Instagram CAROUSEL up to 10, Facebook
multi-photo, X up to 4 images on the first tweet) and fall back to the single
image otherwise. The dashboard previews all 5 slides per bundle.

## First-comment link + auto-UTM

Main post copy is **link-free by design**: `publishBundle` strips URLs with
`stripLinks` (writer prompts also say "no URL in any draft"). After a post
succeeds, a first comment/reply is posted best-effort with the UTM-tagged CTA
(`firstCommentText` in `src/lib/publishers/utm.ts`): LinkedIn, Facebook, X and
Instagram (where the permission is granted); TikTok has no comment API here and
is skipped. A first-comment failure is recorded as `firstCommentError` and
**never fails the post itself** — the dashboard shows the comment id or error.
UTM tagging (`withUtm`): `?utm_source=<platform>&utm_medium=organic&utm_campaign=<pillar>_<idea-slug>`,
existing query params preserved, never duplicated.

## How to verify each new feature

```bash
npm test   # covers UTM, stripLinks/first-comment text, 5-slide carousel + slide params,
           # winning-pattern scoring/ranking, sync-analytics graceful skip (no tokens),
           # and the presence of sync-analytics / cron / edge slide handling
# Manual: POST /.netlify/functions/sync-analytics  (after publishing something)
#         GET  /api/analytics                       (top 5 winning patterns)
#         GET  /og-image?format=square&slide=2&role=problem&title=Test&body=Body
```
