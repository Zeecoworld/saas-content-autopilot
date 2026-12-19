import { z } from "zod";
import { fetchJson, requireEnv, SkippedPublish, type PlatformPublisher, type PublishPayload } from "./types";

export const tiktokPublisher: PlatformPublisher = {
  platform: "tiktok",
  async publish(payload: PublishPayload) {
    if (!payload.videoUrl) {
      throw new SkippedPublish("tiktok",
        "No videoUrl attached. Add a public HTTPS .mp4 in the dashboard or via VIDEO_RENDER_WEBHOOK_URL, then publish again.");
    }
    const token = requireEnv("tiktok", "TIKTOK_ACCESS_TOKEN");
    const out = await fetchJson("tiktok", "https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        post_info: {
          title: payload.text.slice(0, 2200),
          // Unaudited TikTok apps may only post SELF_ONLY (private).
          privacy_level: process.env.TIKTOK_PRIVACY_LEVEL ?? "SELF_ONLY",
          disable_duet: false, disable_comment: false, disable_stitch: false,
        },
        source_info: { source: "PULL_FROM_URL", video_url: payload.videoUrl },
      }),
    });
    const parsed = z.object({ data: z.object({ publish_id: z.string().min(1) }) }).parse(out);
    return { postId: parsed.data.publish_id };
  },
};
