// Offline self-test: mock agent + memory storage + publisher helpers. No network, no keys.
process.env.GEMINI_API_KEY = "";
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { generateDraft } from "../src/lib/services";
import { getStorage } from "../src/lib/storage";
import { splitThread } from "../src/lib/publishers/x";
import { statusFromResults } from "../src/lib/publishers";
import { tiktokPublisher } from "../src/lib/publishers/tiktok";
import { SkippedPublish } from "../src/lib/publishers/types";
import { firstCommentText, slugify, stripLinks, utmUrlFor, withUtm } from "../src/lib/publishers/utm";
import { carouselImageUrls, carouselSlidesFor } from "../src/lib/content-bundle";
import { rankTopPerformers, scoreMetrics, syncAnalytics } from "../src/lib/analytics";

async function main() {
  const bundle = await generateDraft();
  assert.equal(bundle.status, "pending_approval");
  assert.equal(bundle.ideas.length, 5, "5 ideas, one per pillar");
  assert.equal(new Set(bundle.ideas.map((i) => i.pillar)).size, 5);
  assert.ok(bundle.drafts.linkedin.length > 100);
  assert.ok(bundle.videoScript.storyboard.length >= 2);
  assert.ok(bundle.critiqueScore >= 70, `critique ${bundle.critiqueScore}`);
  const stored = await getStorage().getBundle(bundle.id);
  assert.equal(stored?.id, bundle.id);
  const topics = await getStorage().listPastTopics();
  assert.ok(topics[0]?.includes(bundle.selectedIdea.title));

  const posts = splitThread("a".repeat(200) + "\n---\n" + "word ".repeat(100));
  assert.ok(posts.every((p) => p.length <= 280), "thread posts within 280 chars");

  const at = new Date().toISOString();
  assert.equal(statusFromResults([{ platform: "x", status: "published", attemptedAt: at }]), "published");
  assert.equal(statusFromResults([
    { platform: "x", status: "published", attemptedAt: at },
    { platform: "tiktok", status: "skipped", attemptedAt: at }]), "partial_failed");
  assert.equal(statusFromResults([{ platform: "x", status: "failed", attemptedAt: at }]), "failed");

  await assert.rejects(
    tiktokPublisher.publish({ platform: "tiktok", text: "hi" }),
    (e: unknown) => e instanceof SkippedPublish);

  // Contact/Privacy pages, Gemini-only labelling, Google/TikTok UI.
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  assert.ok(existsSync(join(root, "src/app/contact/page.tsx")), "contact page exists");
  assert.ok(existsSync(join(root, "src/app/privacy/page.tsx")), "privacy page exists");
  const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
  assert.ok(css.includes("#1a73e8"), "Google blue in CSS");
  assert.ok(css.includes('"TikTok Sans"'), "TikTok Sans display stack in CSS");
  const nodes = readFileSync(join(root, "src/agent/nodes.ts"), "utf8");
  assert.ok(nodes.includes("Google Gemini — the SOLE LLM"), "Gemini-only header in agent");
  assert.ok(!/openai|anthropic|claude/i.test(nodes), "no other LLM provider in agent");
  const { parseProfile, resolveContactEmail } = await import("../src/lib/saas-profile");
  const withEmail = parseProfile({ ...((await getStorage().getProfile()) as object), contactEmail: "hello@example.com" });
  assert.equal(resolveContactEmail(withEmail), "hello@example.com");
  assert.equal(resolveContactEmail(await getStorage().getProfile()), undefined);

  // --- Feature 4: Auto-UTM ---
  assert.equal(slugify("The Real Cost of Chasing Clients!"), "the-real-cost-of-chasing-clients");
  const utm = withUtm("https://example.com/pricing?ref=blog", "linkedin", "pain-point-story", "the-real-cost");
  const utmUrl = new URL(utm);
  assert.equal(utmUrl.searchParams.get("ref"), "blog", "existing query preserved");
  assert.equal(utmUrl.searchParams.get("utm_source"), "linkedin");
  assert.equal(utmUrl.searchParams.get("utm_medium"), "organic");
  assert.equal(utmUrl.searchParams.get("utm_campaign"), "pain-point-story_the-real-cost");
  assert.ok(utmUrlFor(bundle, "x").includes(`utm_campaign=${bundle.selectedIdea.pillar}_`), "bundle UTM campaign");
  // Main post copy stays link-free; the link lives in the first comment.
  assert.ok(!/https?:\/\//.test(stripLinks(bundle.drafts.linkedin)), "linkedin draft stripped of URLs");
  assert.equal(stripLinks("Read this https://example.com/a and that"), "Read this and that");
  const comment = firstCommentText(bundle, "linkedin");
  assert.ok(comment.includes("utm_source=linkedin") && comment.includes(bundle.selectedIdea.pillar),
    "first comment carries UTM-tagged CTA link");

  // --- Feature 2: 5-slide carousel ---
  const slides = carouselSlidesFor(bundle);
  assert.equal(slides.length, 5, "carousel has 5 slides");
  assert.deepEqual(slides.map((s) => s.role), ["cover", "problem", "insight", "solution", "cta"]);
  assert.ok(bundle.imageSpec.slides?.length === 5, "mock mediaSpec outputs 5 slides");
  process.env.SITE_URL = "https://example.netlify.app";
  const urls = carouselImageUrls(bundle, "square");
  assert.equal(urls.length, 5, "5 carousel image URLs");
  assert.ok(urls.every((u) => u.includes("slide=")), "slide param in carousel URLs");
  assert.ok(urls[1]?.includes("role=problem"), "slide 2 is the problem slide");

  // --- Feature 1: closed-loop feedback ---
  assert.equal(scoreMetrics({ likes: 10, comments: 2, shares: 1, saves: 3, views: 100 }), 10 + 6 + 4 + 15 + 1);
  const storage = getStorage();
  await storage.saveWinningPatterns([{
    pillar: "build-in-public", title: "Building in public wins", hook: "We shipped this week",
    platform: "linkedin", engagementScore: 120,
    metrics: { platform: "linkedin", postId: "p1", likes: 50, comments: 10, shares: 5, saves: 4, views: 0, engagementScore: 120, fetchedAt: at, unavailable: false },
  }]);
  const boosted = await generateDraft();
  assert.equal(boosted.selectedIdea.pillar, "build-in-public",
    "winning pillar (build-in-public) is boosted to the top idea by the feedback loop");
  // rankTopPerformers: highest weighted score wins, top 5 only.
  const ranked = rankTopPerformers([
    { bundle, metrics: { platform: "x", postId: "a", likes: 1, comments: 0, shares: 0, saves: 0, views: 0, engagementScore: 1, fetchedAt: at, unavailable: false } },
    { bundle: boosted, metrics: { platform: "linkedin", postId: "b", likes: 0, comments: 0, shares: 0, saves: 10, views: 0, engagementScore: 50, fetchedAt: at, unavailable: false } },
  ]);
  assert.equal(ranked[0]?.metrics.postId, "b", "saves outweigh likes in ranking");
  assert.equal(ranked.length, 2);
  // syncAnalytics with no tokens / no published posts: skips gracefully, never throws.
  const summary = await syncAnalytics(storage);
  assert.equal(summary.postsChecked, 0, "no published posts to sync in the mock run");
  assert.equal(summary.topPerformers.length, 0);
  // Sync function + cron + edge slide support exist.
  assert.ok(existsSync(join(root, "netlify/functions/sync-analytics.ts")), "sync-analytics function exists");
  const toml = readFileSync(join(root, "netlify.toml"), "utf8");
  assert.ok(toml.includes('"sync-analytics"') && toml.includes("0 6 * * 1"), "weekly sync-analytics cron in netlify.toml");
  const edge = readFileSync(join(root, "netlify/edge-functions/og-image.tsx"), "utf8");
  assert.ok(edge.includes('q.get("slide")') && edge.includes('q.get("role")'), "edge function renders carousel slides");
  assert.ok(existsSync(join(root, "src/lib/publishers/utm.ts")), "UTM helper exists");
  assert.ok(existsSync(join(root, "src/lib/analytics.ts")), "analytics engine exists");
  const schema = readFileSync(join(root, "supabase/schema.sql"), "utf8");
  assert.ok(schema.includes("post_metrics") && schema.includes("winning_patterns"), "feedback tables in schema.sql");


  console.log("selftest OK: mock draft", bundle.selectedIdea.title,
    "| critique", Math.round(bundle.critiqueScore), "| source", bundle.source);
}
main().catch((e) => { console.error(e); process.exit(1); });
