import { z } from "zod";
import type { Platform } from "@/lib/content-bundle";

export const PublishPayloadSchema = z.object({
  platform: z.enum(["linkedin", "instagram", "facebook", "tiktok", "x"]),
  text: z.string().min(1),
  imageUrl: z.string().url().optional(),
  /** Carousel slide images (first = imageUrl). Platforms that support
   *  multi-image/carousel use these; others use imageUrl only. */
  imageUrls: z.array(z.string().url()).min(1).max(10).optional(),
  videoUrl: z.string().url().optional(),
  linkUrl: z.string().url().optional(),
});
export type PublishPayload = z.infer<typeof PublishPayloadSchema>;

export interface PublishOutcome { postId: string; url?: string; warning?: string }
export interface PlatformPublisher {
  readonly platform: Platform;
  publish(payload: PublishPayload): Promise<PublishOutcome>;
  /** Optional first-comment / reply carrying the CTA link. Implemented only
   *  where the platform API supports it; absence = skip gracefully. */
  postFirstComment?(postId: string, text: string): Promise<{ commentId: string }>;
}

export class PublishError extends Error {
  constructor(public platform: Platform, message: string, public status?: number) {
    super(message); this.name = "PublishError";
  }
}
export class SkippedPublish extends Error {
  constructor(public platform: Platform, message: string) { super(message); this.name = "SkippedPublish"; }
}

export function requireEnv(platform: Platform, name: string): string {
  const v = process.env[name];
  if (!v) throw new PublishError(platform, `${name} is not configured`);
  return v;
}

export async function fetchJson(platform: Platform, url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try { res = await fetch(url, init); }
  catch (e) { throw new PublishError(platform, `Network error: ${e instanceof Error ? e.message : String(e)}`); }
  const text = await res.text();
  let body: unknown;
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 500) }; }
  if (!res.ok) {
    const detail = typeof body === "object" && body !== null
      ? JSON.stringify(body).slice(0, 600) : String(body);
    throw new PublishError(platform, `HTTP ${res.status}: ${detail}`, res.status);
  }
  return body;
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
