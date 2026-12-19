import { z } from "zod";
import { fetchJson, PublishError, requireEnv, sleep, type PlatformPublisher, type PublishPayload } from "./types";

const API = "https://api.linkedin.com/rest";
/** Versions are sunset about a year after release: bump this (or set LINKEDIN_VERSION). */
export const linkedinVersion = () => process.env.LINKEDIN_VERSION || "202611";

/** The Posts API reads commentary as "little text", where these characters are
 *  reserved and must be escaped. "#hashtag" is left alone so it still works. */
export function escapeCommentary(text: string): string {
  return text.replace(/[\\|{}@\[\]()<>*_~]|#(?![\p{L}\p{N}])/gu, "\\$&");
}
function headers(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json",
    "LinkedIn-Version": linkedinVersion(), "X-Restli-Protocol-Version": "2.0.0" };
}

/** Upload an image via LinkedIn's initializeUpload flow; returns the image URN. */
async function uploadImage(token: string, author: string, imageUrl: string): Promise<string> {
  const init = await fetchJson("linkedin", `${API}/images?action=initializeUpload`, {
    method: "POST", headers: headers(token),
    body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
  });
  const parsed = z.object({ value: z.object({
    uploadUrl: z.string().url(), image: z.string().min(1) }) }).parse(init);
  const img = await fetch(imageUrl);
  if (!img.ok) throw new PublishError("linkedin", `Could not fetch imageUrl (HTTP ${img.status})`);
  const put = await fetch(parsed.value.uploadUrl, {
    method: "PUT", headers: { Authorization: `Bearer ${token}` },
    body: Buffer.from(await img.arrayBuffer()),
  });
  if (!put.ok) throw new PublishError("linkedin", `Image upload failed (HTTP ${put.status})`, put.status);
  return parsed.value.image;
}

/** Native video: initialize, upload the parts, finalize, wait until ready. */
async function uploadVideo(token: string, author: string, videoUrl: string): Promise<string> {
  const res = await fetch(videoUrl);
  if (!res.ok) throw new PublishError("linkedin", `Could not fetch videoUrl (HTTP ${res.status})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const call = (path: string, body: unknown) => fetchJson("linkedin", `${API}/${path}`,
    { method: "POST", headers: headers(token), body: JSON.stringify(body) });
  const { value } = z.object({ value: z.object({
    video: z.string().min(1), uploadToken: z.string().default(""),
    uploadInstructions: z.array(z.object({ uploadUrl: z.string().url(), firstByte: z.number(), lastByte: z.number() })).min(1),
  }) }).parse(await call("videos?action=initializeUpload", { initializeUploadRequest: {
    owner: author, fileSizeBytes: bytes.length, uploadCaptions: false, uploadThumbnail: false } }));
  const uploadedPartIds: string[] = [];
  for (const part of value.uploadInstructions) {
    const put = await fetch(part.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" },
      body: bytes.subarray(part.firstByte, part.lastByte + 1) });
    const etag = put.headers.get("etag");
    if (!put.ok || !etag) throw new PublishError("linkedin", `Video upload failed (HTTP ${put.status})`, put.status);
    uploadedPartIds.push(etag);
  }
  await call("videos?action=finalizeUpload", { finalizeUploadRequest: {
    video: value.video, uploadToken: value.uploadToken, uploadedPartIds } });
  for (let attempt = 0; attempt < 120; attempt++) {
    const { status } = z.object({ status: z.string() }).parse(await fetchJson("linkedin",
      `${API}/videos/${encodeURIComponent(value.video)}`, { method: "GET", headers: headers(token) }));
    if (status === "AVAILABLE") return value.video;
    if (status === "PROCESSING_FAILED") break;
    await sleep(5000);
  }
  throw new PublishError("linkedin", "Video processing did not complete");
}

/** Normalise a post id to a LinkedIn URN for the comments API. */
function postUrn(postId: string): string {
  if (postId.startsWith("urn:li:")) return postId;
  // Posts created via /rest/posts come back as a share/ugcPost id.
  return `urn:li:ugcPost:${postId}`;
}

export const linkedinPublisher: PlatformPublisher = {
  platform: "linkedin",
  async publish(payload: PublishPayload) {
    const token = requireEnv("linkedin", "LINKEDIN_ACCESS_TOKEN");
    const author = requireEnv("linkedin", "LINKEDIN_AUTHOR_URN");
    const body: Record<string, unknown> = {
      author, commentary: escapeCommentary(payload.text), visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
    };
    // Carousel: upload every slide image and post as multiImage (up to 9 on
    // LinkedIn; we send at most 5). If a slide upload fails, fall back to the
    // first image as a single-image post rather than failing the whole post.
    const imageUrls = payload.videoUrl ? [] : (payload.imageUrls ?? (payload.imageUrl ? [payload.imageUrl] : [])).slice(0, 5);
    if (payload.videoUrl) {
      body.content = { media: { id: await uploadVideo(token, author, payload.videoUrl) } };
    } else if (imageUrls.length > 1) {
      try {
        const urns = [];
        for (const url of imageUrls) urns.push(await uploadImage(token, author, url));
        body.content = { multiImage: { images: urns.map((id) => ({ id })) } };
      } catch {
        const imageUrn = await uploadImage(token, author, imageUrls[0] as string);
        body.content = { media: { id: imageUrn } };
      }
    } else if (imageUrls.length === 1) {
      const imageUrn = await uploadImage(token, author, imageUrls[0] as string);
      body.content = { media: { id: imageUrn } };
    }
    const res = await fetch(`${API}/posts`, {
      method: "POST", headers: headers(token), body: JSON.stringify(body) });
    if (!res.ok) throw new PublishError("linkedin", `HTTP ${res.status}: ${(await res.text()).slice(0, 600)}`, res.status);
    const postId = res.headers.get("x-restli-id") ?? res.headers.get("X-RestLi-Id") ?? "unknown";
    return { postId, url: `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}/` };
  },
  /** First comment carrying the CTA link. Requires w_member_social /
   *  w_organization_social; a failure here is recorded, never fatal. */
  async postFirstComment(postId: string, text: string) {
    const token = requireEnv("linkedin", "LINKEDIN_ACCESS_TOKEN");
    const author = requireEnv("linkedin", "LINKEDIN_AUTHOR_URN");
    const out = await fetchJson("linkedin",
      `${API}/socialActions/${encodeURIComponent(postUrn(postId))}/comments`, {
        method: "POST", headers: headers(token),
        body: JSON.stringify({ actor: author, message: { text } }),
      });
    const parsed = z.object({ id: z.string().min(1).optional(), value: z.object({ id: z.string().min(1) }).optional() }).passthrough().parse(out);
    return { commentId: parsed.id ?? parsed.value?.id ?? "unknown" };
  },
};
