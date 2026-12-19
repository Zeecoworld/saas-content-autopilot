import { z } from "zod";
import { fetchJson, PublishError, requireEnv, SkippedPublish, sleep,
  type PlatformPublisher, type PublishPayload } from "./types";

const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v23.0"}`;

async function createContainer(igUserId: string, token: string, params: URLSearchParams): Promise<string> {
  const container = z.object({ id: z.string().min(1) }).parse(
    await fetchJson("instagram", `${graph()}/${igUserId}/media`, { method: "POST", body: params }));
  return container.id;
}

async function pollContainer(containerId: string, token: string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    const status = z.object({ status_code: z.string().optional() }).parse(
      await fetchJson("instagram",
        `${graph()}/${containerId}?fields=status_code&access_token=${encodeURIComponent(token)}`,
        { method: "GET" }));
    if (status.status_code === "FINISHED") return;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new PublishError("instagram", `Media container ${status.status_code}`);
    }
    if (attempt === 119) throw new PublishError("instagram", "Media container did not finish in time");
    await sleep(5000);
  }
}

export const instagramPublisher: PlatformPublisher = {
  platform: "instagram",
  async publish(payload: PublishPayload) {
    const igUserId = requireEnv("instagram", "IG_USER_ID");
    const token = requireEnv("instagram", "META_PAGE_ACCESS_TOKEN");
    if (!payload.videoUrl && !payload.imageUrl) {
      throw new SkippedPublish("instagram",
        "Instagram needs a public imageUrl (set SITE_URL) or videoUrl; text-only posts are not supported by the API.");
    }
    let containerId: string;
    if (payload.videoUrl) {
      const create = new URLSearchParams({ access_token: token, caption: payload.text });
      create.set("media_type", "REELS"); create.set("video_url", payload.videoUrl);
      containerId = await createContainer(igUserId, token, create);
    } else {
      const imageUrls = (payload.imageUrls ?? [payload.imageUrl as string]).slice(0, 10);
      if (imageUrls.length > 1) {
        // Native carousel: one child container per slide, then a CAROUSEL
        // container listing the children. (IG allows up to 10 items.)
        const children: string[] = [];
        for (const url of imageUrls) {
          const child = new URLSearchParams({ access_token: token, image_url: url });
          child.set("is_carousel_item", "true");
          children.push(await createContainer(igUserId, token, child));
        }
        for (const child of children) await pollContainer(child, token);
        const carousel = new URLSearchParams({ access_token: token, caption: payload.text });
        carousel.set("media_type", "CAROUSEL");
        carousel.set("children", children.join(","));
        containerId = await createContainer(igUserId, token, carousel);
      } else {
        const create = new URLSearchParams({ access_token: token, caption: payload.text });
        create.set("image_url", payload.imageUrl as string);
        containerId = await createContainer(igUserId, token, create);
      }
    }
    await pollContainer(containerId, token);
    const published = z.object({ id: z.string().min(1) }).parse(
      await fetchJson("instagram", `${graph()}/${igUserId}/media_publish`, {
        method: "POST",
        body: new URLSearchParams({ access_token: token, creation_id: containerId }),
      }));
    // The media id is not the public shortcode, so ask for the real permalink.
    // The post is already live: a failed lookup must not fail it.
    try {
      const { permalink } = z.object({ permalink: z.string().url() }).parse(await fetchJson("instagram",
        `${graph()}/${published.id}?fields=permalink&access_token=${encodeURIComponent(token)}`, { method: "GET" }));
      return { postId: published.id, url: permalink };
    } catch {
      return { postId: published.id };
    }
  },
  /** First comment on the published media. Requires instagram_manage_comments;
   *  the permission is not granted on every app, so a failure is recorded
   *  (never fatal) and the dashboard shows it. */
  async postFirstComment(postId: string, text: string) {
    const token = requireEnv("instagram", "META_PAGE_ACCESS_TOKEN");
    const params = new URLSearchParams({ access_token: token, message: text });
    const out = await fetchJson("instagram", `${graph()}/${postId}/comments`, { method: "POST", body: params });
    const parsed = z.object({ id: z.string().min(1) }).parse(out);
    return { commentId: parsed.id };
  },
};
