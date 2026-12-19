import { z } from "zod";
import {
  PostMetricsSchema, WinningPatternSchema,
  type ContentBundle, type Platform, type PostMetrics, type WinningPattern,
} from "./content-bundle";
import type { StorageAdapter } from "./storage";
import { linkedinVersion } from "./publishers/linkedin";
import { fetchJson } from "./publishers/types";

/**
 * Closed-loop performance feedback engine.
 *
 * Once a week `netlify/functions/sync-analytics.ts` pulls engagement for
 * every published post (likes / comments / shares / saves / views — whatever
 * each platform's API actually returns), scores it, and saves the top 5
 * performers as winning patterns. The next `ideaGenNode` run receives those
 * patterns and Gemini doubles down on the hooks, pain points and pillars
 * that really engaged, instead of guessing.
 *
 * Honest limits: not every platform exposes every metric, and some endpoints
 * need extra scopes/app review. A platform that returns nothing is SKIPPED
 * (recorded as unavailable), never faked and never fatal.
 */

export const TOP_PERFORMERS = 5;

/** Weighted engagement: a save/share/comment is worth more than a like. */
export function scoreMetrics(m: Pick<PostMetrics, "likes" | "comments" | "shares" | "saves" | "views">): number {
  return m.likes * 1 + m.comments * 3 + m.shares * 4 + m.saves * 5 + Math.round(m.views * 0.01);
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const totalCount = (v: unknown): number => {
  // Graph API shape: { data: [...], summary: { total_count } }
  if (typeof v === "object" && v !== null && "summary" in v) return num((v as { summary?: { total_count?: unknown } }).summary?.total_count);
  return num(v);
};

/** Fetch metrics for one published post. Returns null when the platform /
 *  token cannot return metrics (graceful skip). Never throws. */
export async function fetchMetrics(platform: Platform, postId: string): Promise<PostMetrics | null> {
  const fetchedAt = new Date().toISOString();
  try {
    if (platform === "x") {
      const out = await fetchJson("x", `https://api.twitter.com/2/tweets/${encodeURIComponent(postId)}?tweet.fields=public_metrics`, {
        method: "GET",
        headers: { Authorization: `Bearer ${process.env.X_BEARER_TOKEN ?? process.env.X_ACCESS_TOKEN ?? ""}` },
      });
      // X v2 tweet lookup needs OAuth 2.0 user token / bearer; a plain
      // bearer token only works for public tweets. If it fails, fetchJson
      // throws and we fall through to the null (skip) below.
      const metrics = (out as { data?: { public_metrics?: Record<string, number> } }).data?.public_metrics ?? {};
      const m = { likes: num(metrics.like_count), comments: num(metrics.reply_count), shares: num(metrics.retweet_count) + num(metrics.quote_count), saves: 0, views: num(metrics.impression_count) };
      return PostMetricsSchema.parse({ platform, postId, ...m, engagementScore: scoreMetrics(m), fetchedAt });
    }
    if (platform === "facebook" || platform === "instagram") {
      const version = process.env.META_GRAPH_VERSION ?? "v23.0";
      const token = process.env.META_PAGE_ACCESS_TOKEN;
      if (!token) return null;
      const fields = platform === "facebook"
        ? "likes.summary(true),comments.summary(true),shares"
        : "like_count,comments_count";
      const out = await fetchJson(platform,
        `https://graph.facebook.com/${version}/${encodeURIComponent(postId)}?fields=${fields}&access_token=${encodeURIComponent(token)}`,
        { method: "GET" });
      const o = out as Record<string, unknown>;
      const m = platform === "facebook"
        ? { likes: totalCount(o.likes), comments: totalCount(o.comments), shares: num((o.shares as { count?: number } | undefined)?.count), saves: 0, views: 0 }
        : { likes: num(o.like_count), comments: num(o.comments_count), shares: 0, saves: 0, views: 0 };
      return PostMetricsSchema.parse({ platform, postId, ...m, engagementScore: scoreMetrics(m), fetchedAt });
    }
    if (platform === "linkedin") {
      const token = process.env.LINKEDIN_ACCESS_TOKEN;
      if (!token) return null;
      const urn = postId.startsWith("urn:li:") ? postId : `urn:li:ugcPost:${postId}`;
      // LinkedIn exposes like/comment totals via the socialActions endpoints.
      // Shares are not exposed by a public read endpoint, so they stay 0.
      const likesOut = await fetchJson("linkedin",
        `https://api.linkedin.com/rest/socialActions/${encodeURIComponent(urn)}/likes?count=0`, {
          method: "GET",
          headers: { Authorization: `Bearer ${token}`, "LinkedIn-Version": linkedinVersion(), "X-Restli-Protocol-Version": "2.0.0" },
        });
      const commentsOut = await fetchJson("linkedin",
        `https://api.linkedin.com/rest/socialActions/${encodeURIComponent(urn)}/comments?count=0`, {
          method: "GET",
          headers: { Authorization: `Bearer ${token}`, "LinkedIn-Version": linkedinVersion(), "X-Restli-Protocol-Version": "2.0.0" },
        });
      const paging = (o: unknown): number => {
        const p = (o as { paging?: { total?: number } }).paging?.total;
        return typeof p === "number" ? p : 0;
      };
      const m = { likes: paging(likesOut), comments: paging(commentsOut), shares: 0, saves: 0, views: 0 };
      return PostMetricsSchema.parse({ platform, postId, ...m, engagementScore: scoreMetrics(m), fetchedAt });
    }
    if (platform === "tiktok") {
      const token = process.env.TIKTOK_ACCESS_TOKEN;
      if (!token) return null;
      // TikTok Research/video.query needs a video id (not the publish_id
      // returned at publish time) and extra approval; attempt it, skip on
      // any error rather than inventing numbers.
      const out = await fetchJson("tiktok", "https://open.tiktokapis.com/v2/video/query/", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ video_ids: [postId], fields: ["like_count", "comment_count", "share_count", "view_count"] }),
      });
      const video = (out as { data?: { videos?: Array<Record<string, number>> } }).data?.videos?.[0];
      if (!video) return null;
      const m = { likes: num(video.like_count), comments: num(video.comment_count), shares: num(video.share_count), saves: 0, views: num(video.view_count) };
      return PostMetricsSchema.parse({ platform, postId, ...m, engagementScore: scoreMetrics(m), fetchedAt });
    }
    return null;
  } catch {
    return null; // skipped gracefully — recorded as unavailable by the caller
  }
}

/** Rank (bundle, metrics) pairs into the top-N winning patterns. Pure and testable. */
export function rankTopPerformers(
  entries: Array<{ bundle: ContentBundle; metrics: PostMetrics }>,
  topN = TOP_PERFORMERS,
): WinningPattern[] {
  return [...entries]
    .sort((a, b) => b.metrics.engagementScore - a.metrics.engagementScore)
    .slice(0, topN)
    .map(({ bundle, metrics }) => WinningPatternSchema.parse({
      pillar: bundle.selectedIdea.pillar,
      title: bundle.selectedIdea.title,
      hook: bundle.selectedIdea.hook,
      platform: metrics.platform,
      engagementScore: metrics.engagementScore,
      metrics,
      bundleId: bundle.id,
    }));
}

export interface SyncSummary {
  bundlesChecked: number;
  postsChecked: number;
  metricsFetched: number;
  metricsUnavailable: number;
  topPerformers: WinningPattern[];
}

/** Weekly sync: pull metrics for published posts, save them, rank the top 5. */
export async function syncAnalytics(storage: StorageAdapter): Promise<SyncSummary> {
  const bundles = (await storage.listBundles(100))
    .filter((b) => b.status === "published" || b.status === "partial_failed");
  const entries: Array<{ bundle: ContentBundle; metrics: PostMetrics }> = [];
  let postsChecked = 0;
  let fetched = 0;
  let unavailable = 0;
  const allMetrics: PostMetrics[] = [];

  for (const bundle of bundles) {
    for (const result of bundle.publishResults) {
      if (result.status !== "published" || !result.postId) continue;
      postsChecked++;
      const metrics = await fetchMetrics(result.platform, result.postId);
      if (metrics) {
        const withBundle = { ...metrics, bundleId: bundle.id };
        entries.push({ bundle, metrics: withBundle });
        allMetrics.push(withBundle);
        fetched++;
      } else {
        unavailable++;
        allMetrics.push(PostMetricsSchema.parse({
          platform: result.platform, postId: result.postId, bundleId: bundle.id,
          engagementScore: 0, fetchedAt: new Date().toISOString(), unavailable: true,
        }));
      }
    }
  }
  if (allMetrics.length > 0) await storage.savePostMetrics(allMetrics);
  const topPerformers = rankTopPerformers(entries);
  if (topPerformers.length > 0) await storage.saveWinningPatterns(topPerformers);
  return {
    bundlesChecked: bundles.length,
    postsChecked,
    metricsFetched: fetched,
    metricsUnavailable: unavailable,
    topPerformers,
  };
}
