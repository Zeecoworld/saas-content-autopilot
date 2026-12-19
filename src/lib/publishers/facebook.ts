import { z } from "zod";
import { fetchJson, PublishError, requireEnv, type PlatformPublisher, type PublishPayload } from "./types";

const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v23.0"}`;

async function uploadUnpublishedPhoto(pageId: string, token: string, url: string): Promise<string> {
  const params = new URLSearchParams({ access_token: token, url, published: "false" });
  const out = await fetchJson("facebook", `${graph()}/${pageId}/photos`, { method: "POST", body: params });
  return z.object({ id: z.string().min(1) }).parse(out).id;
}

export const facebookPublisher: PlatformPublisher = {
  platform: "facebook",
  async publish(payload: PublishPayload) {
    const pageId = requireEnv("facebook", "META_PAGE_ID");
    const token = requireEnv("facebook", "META_PAGE_ACCESS_TOKEN");
    let endpoint: string; const params = new URLSearchParams({ access_token: token });
    if (payload.videoUrl) {
      endpoint = `${graph()}/${pageId}/videos`;
      params.set("file_url", payload.videoUrl); params.set("description", payload.text);
    } else if (payload.imageUrl) {
      // Carousel (multi-photo): upload each slide unpublished, then attach them
      // to one feed post. Falls back to a single /photos post on any error.
      const imageUrls = (payload.imageUrls ?? [payload.imageUrl]).slice(0, 5);
      if (imageUrls.length > 1) {
        try {
          const ids: string[] = [];
          for (const url of imageUrls) ids.push(await uploadUnpublishedPhoto(pageId, token, url));
          const feed = new URLSearchParams({ access_token: token, message: payload.text });
          ids.forEach((id, i) => feed.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
          const out = await fetchJson("facebook", `${graph()}/${pageId}/feed`, { method: "POST", body: feed });
          const parsed = z.object({ id: z.string().min(1) }).parse(out);
          return { postId: parsed.id, url: `https://www.facebook.com/${parsed.id}` };
        } catch (e) {
          // Fall through to the single-photo post below.
          console.warn("facebook carousel failed, falling back to single photo", e);
        }
      }
      endpoint = `${graph()}/${pageId}/photos`;
      params.set("url", payload.imageUrl); params.set("caption", payload.text);
    } else {
      endpoint = `${graph()}/${pageId}/feed`;
      params.set("message", payload.text);
      // No link in the main post: the CTA link goes in the first comment.
    }
    const out = await fetchJson("facebook", endpoint, { method: "POST", body: params });
    const parsed = z.object({ id: z.string().min(1) }).parse(out);
    return { postId: parsed.id, url: `https://www.facebook.com/${parsed.id}` };
  },
  /** First comment carrying the CTA link (Meta Graph API /{post-id}/comments).
   *  Requires pages_manage_posts; failure is recorded, never fatal. */
  async postFirstComment(postId: string, text: string) {
    const token = requireEnv("facebook", "META_PAGE_ACCESS_TOKEN");
    const params = new URLSearchParams({ access_token: token, message: text });
    const out = await fetchJson("facebook", `${graph()}/${postId}/comments`, { method: "POST", body: params });
    const parsed = z.object({ id: z.string().min(1) }).parse(out);
    return { commentId: parsed.id };
  },
};
