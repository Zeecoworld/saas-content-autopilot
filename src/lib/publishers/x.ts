import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { fetchJson, PublishError, requireEnv, sleep, type PlatformPublisher, type PublishPayload } from "./types";

const enc = (s: string) => encodeURIComponent(s).replace(/[!*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

function oauthHeader(method: string, url: string, query: Record<string, string> = {}): string {
  const consumerKey = requireEnv("x", "X_API_KEY");
  const consumerSecret = requireEnv("x", "X_API_SECRET");
  const token = requireEnv("x", "X_ACCESS_TOKEN");
  const tokenSecret = requireEnv("x", "X_ACCESS_SECRET");
  const oauth: Record<string, string> = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: token, oauth_version: "1.0",
  };
  const paramString = Object.entries({ ...oauth, ...query })
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&");
  const base = [method.toUpperCase(), enc(url), enc(paramString)].join("&");
  const signingKey = `${enc(consumerSecret)}&${enc(tokenSecret)}`;
  oauth.oauth_signature = createHmac("sha1", signingKey).update(base).digest("base64");
  return "OAuth " + Object.entries(oauth).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(", ");
}

async function uploadImage(imageUrl: string): Promise<string> {
  const img = await fetch(imageUrl);
  if (!img.ok) throw new PublishError("x", `Could not fetch imageUrl (HTTP ${img.status})`);
  const bytes = Buffer.from(await img.arrayBuffer());
  // v2 chunked upload (the v1.1 media endpoints were shut down in June 2025).
  // JSON and multipart bodies are not part of the OAuth 1.0a signature.
  const base = "https://api.x.com/2/media/upload";
  const initUrl = `${base}/initialize`;
  const init = z.object({ data: z.object({ id: z.string().min(1) }) }).parse(await fetchJson("x", initUrl, {
    method: "POST",
    headers: { Authorization: oauthHeader("POST", initUrl), "Content-Type": "application/json" },
    body: JSON.stringify({ media_type: "image/png", total_bytes: bytes.length, media_category: "tweet_image" }),
  }));
  const id = init.data.id;
  const form = new FormData();
  form.set("segment_index", "0");
  form.set("media", new Blob([bytes], { type: "image/png" }), "image.png");
  const appendUrl = `${base}/${id}/append`;
  await fetchJson("x", appendUrl, { method: "POST",
    headers: { Authorization: oauthHeader("POST", appendUrl) }, body: form });
  const finUrl = `${base}/${id}/finalize`;
  await fetchJson("x", finUrl, { method: "POST",
    headers: { Authorization: oauthHeader("POST", finUrl) } });
  return id;
}

async function uploadVideo(videoUrl: string): Promise<string> {
  const res = await fetch(videoUrl);
  if (!res.ok) throw new PublishError("x", `Could not fetch videoUrl (HTTP ${res.status})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const base = "https://api.x.com/2/media/upload";
  const post = (url: string, body?: string | FormData) => fetchJson("x", url, { method: "POST", body,
    headers: { Authorization: oauthHeader("POST", url),
      ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}) } });
  const media = z.object({ data: z.object({ id: z.string().min(1),
    processing_info: z.object({ state: z.string(), check_after_secs: z.number().optional() }).optional() }) });
  const { id } = media.parse(await post(`${base}/initialize`, JSON.stringify(
    { media_type: "video/mp4", total_bytes: bytes.length, media_category: "tweet_video" }))).data;
  const CHUNK = 4 * 1024 * 1024;
  for (let i = 0; i * CHUNK < bytes.length; i++) {
    const form = new FormData();
    form.set("segment_index", String(i));
    form.set("media", new Blob([bytes.subarray(i * CHUNK, (i + 1) * CHUNK)]), "video.mp4");
    await post(`${base}/${id}/append`, form);
  }
  let info = media.parse(await post(`${base}/${id}/finalize`)).data.processing_info;
  for (let attempt = 0; info && info.state !== "succeeded"; attempt++) {
    if (info.state === "failed" || attempt >= 120) throw new PublishError("x", `Video processing ${info.state}`);
    await sleep((info.check_after_secs ?? 5) * 1000);
    const query = { command: "STATUS", media_id: id };
    info = media.parse(await fetchJson("x", `${base}?${new URLSearchParams(query)}`,
      { method: "GET", headers: { Authorization: oauthHeader("GET", base, query) } })).data.processing_info;
  }
  return id;
}

export function splitThread(text: string): string[] {
  const parts = text.split(/\n---\n/).map((s) => s.trim()).filter(Boolean);
  const posts: string[] = [];
  for (const part of parts.length ? parts : [text]) {
    if (part.length <= 280) { posts.push(part); continue; }
    let rest = part;
    while (rest.length > 280) {
      let cut = rest.lastIndexOf(" ", 277);
      if (cut < 100) cut = 277;
      posts.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim();
    }
    if (rest) posts.push(rest);
  }
  return posts;
}

export async function postTweet(text: string, replyTo?: string, mediaIds?: string[]): Promise<string> {
  const url = "https://api.twitter.com/2/tweets";
  const body: Record<string, unknown> = { text };
  if (replyTo) body.reply = { in_reply_to_tweet_id: replyTo };
  if (mediaIds?.length) body.media = { media_ids: mediaIds };
  const out = z.object({ data: z.object({ id: z.string().min(1) }) }).parse(
    await fetchJson("x", url, { method: "POST",
      headers: { Authorization: oauthHeader("POST", url), "Content-Type": "application/json" },
      body: JSON.stringify(body) }));
  return out.data.id;
}

export const xPublisher: PlatformPublisher = {
  platform: "x",
  async publish(payload: PublishPayload) {
    const posts = splitThread(payload.text);
    // Video is uploaded natively; otherwise up to 4 images on the first tweet.
    const imageUrls = (payload.imageUrls ?? (payload.imageUrl ? [payload.imageUrl] : [])).slice(0, 4);
    const mediaIds: string[] = [];
    if (payload.videoUrl) mediaIds.push(await uploadVideo(payload.videoUrl));
    else for (const url of imageUrls) mediaIds.push(await uploadImage(url));
    const firstId = await postTweet(posts[0] as string, undefined, mediaIds);
    const url = `https://x.com/i/web/status/${firstId}`;
    let replyTo = firstId;
    for (const [i, text] of posts.slice(1).entries()) {
      try { replyTo = await postTweet(text, replyTo); }
      catch (e) {
        // The first tweet is live: failing here would make a retry post it again.
        return { postId: firstId, url, warning: `Thread stopped at post ${i + 2} of ${posts.length}: ${e instanceof Error ? e.message : String(e)}` };
      }
    }
    return { postId: firstId, url };
  },
  /** First reply to the thread carrying the UTM-tagged CTA link. Posting the
   *  link as a reply (not in the tweet body) also avoids X's link penalty /
   *  higher API cost for link tweets. */
  async postFirstComment(postId: string, text: string) {
    const id = await postTweet(text, postId);
    return { commentId: id };
  },
};
