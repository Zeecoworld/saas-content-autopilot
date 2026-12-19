import { carouselImageUrls, imageUrlFor, type ContentBundle, type Platform, type PublishResult } from "@/lib/content-bundle";
import { facebookPublisher } from "./facebook";
import { instagramPublisher } from "./instagram";
import { linkedinPublisher } from "./linkedin";
import { tiktokPublisher } from "./tiktok";
import { PublishPayloadSchema, SkippedPublish, type PlatformPublisher } from "./types";
import { firstCommentText, stripLinks } from "./utm";
import { xPublisher } from "./x";

export const PUBLISHERS: Record<Platform, PlatformPublisher> = {
  linkedin: linkedinPublisher, instagram: instagramPublisher, facebook: facebookPublisher,
  tiktok: tiktokPublisher, x: xPublisher,
};

/** Platforms whose API supports a first-comment / reply after publishing. */
export const FIRST_COMMENT_PLATFORMS: Platform[] = ["linkedin", "facebook", "x", "instagram"];

export function payloadFor(bundle: ContentBundle, platform: Platform) {
  const format = platform === "instagram" ? "square" : platform === "tiktok" ? "vertical" : "landscape";
  const imageUrls = carouselImageUrls(bundle, format);
  return PublishPayloadSchema.parse({
    platform,
    // Main post stays link-free: URLs are stripped here (the CTA link goes in
    // the first comment instead — better reach, and cheaper on X).
    text: stripLinks(bundle.drafts[platform]),
    imageUrl: imageUrlFor(bundle, format),
    ...(imageUrls.length > 0 ? { imageUrls } : {}),
    videoUrl: bundle.videoUrl,
    // linkUrl is deliberately NOT passed: no link in the main post body.
  });
}

/** Publish to every enabled platform; one failure never blocks the others.
 *  After a successful post, a first comment/reply with the UTM-tagged CTA
 *  link is posted best-effort (LinkedIn, Facebook, X, Instagram where
 *  supported). A first-comment failure never fails the post itself. */
export async function publishBundle(bundle: ContentBundle,
  onResult?: (result: PublishResult) => Promise<unknown>): Promise<PublishResult[]> {
  const settled = await Promise.allSettled(bundle.enabledPlatforms.map(async (platform) => {
    const outcome = await PUBLISHERS[platform].publish(payloadFor(bundle, platform));
    const result: PublishResult = { platform, status: "published",
      postId: outcome.postId, attemptedAt: new Date().toISOString() };
    if (outcome.url) result.url = outcome.url;
    if (outcome.warning) result.warning = outcome.warning;
    await onResult?.(result); // record before attempting the first comment
    // First-comment link (best effort, never fails the post).
    if (FIRST_COMMENT_PLATFORMS.includes(platform)) {
      const publisher = PUBLISHERS[platform];
      if (publisher.postFirstComment) {
        try {
          const comment = await publisher.postFirstComment(outcome.postId, firstCommentText(bundle, platform));
          result.firstCommentId = comment.commentId;
        } catch (e) {
          result.firstCommentError = e instanceof Error ? e.message : String(e);
        }
      }
    }
    await onResult?.(result);
    return result;
  }));
  return settled.map((s, i) => {
    const platform = bundle.enabledPlatforms[i] as Platform;
    if (s.status === "fulfilled") return s.value;
    const err: unknown = s.reason;
    return { platform,
      status: err instanceof SkippedPublish ? "skipped" as const : "failed" as const,
      error: err instanceof Error ? err.message : String(err),
      attemptedAt: new Date().toISOString() };
  });
}

export function statusFromResults(results: PublishResult[]): ContentBundle["status"] {
  const published = results.filter((r) => r.status === "published").length;
  if (published === results.length && published > 0) return "published";
  if (published > 0) return "partial_failed";
  return "failed";
}
