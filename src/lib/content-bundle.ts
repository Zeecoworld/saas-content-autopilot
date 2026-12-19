import { z } from "zod";
import { SaaSProfileSchema } from "./saas-profile";

export const PlatformSchema = z.enum(["linkedin", "instagram", "facebook", "tiktok", "x"]);
export type Platform = z.infer<typeof PlatformSchema>;
export const PLATFORMS: Platform[] = ["linkedin", "instagram", "facebook", "tiktok", "x"];

export const PillarSchema = z.enum([
  "pain-point-story", "contrarian-take", "quick-how-to", "myth-busting", "build-in-public",
]);
export type Pillar = z.infer<typeof PillarSchema>;

export const IdeaSchema = z.object({
  title: z.string().min(3).max(200),
  pillar: PillarSchema,
  angle: z.string().min(10).max(600),
  hook: z.string().min(3).max(280),
  engagementScore: z.number().min(0).max(100),
  rationale: z.string().min(3).max(400),
});
export type Idea = z.infer<typeof IdeaSchema>;

export const DraftsSchema = z.object({
  linkedin: z.string().min(20).max(3000),
  instagram: z.string().min(10).max(2200),
  facebook: z.string().min(10).max(3000),
  tiktok: z.string().min(5).max(2200),
  x: z.string().min(5).max(2000), // may be a thread: posts separated by a line containing only ---
});
export type Drafts = z.infer<typeof DraftsSchema>;

/** One slide of a native multi-slide carousel.
 *  Roles are fixed in order: Cover Hook → Problem → Insight → Solution → CTA. */
export const CarouselSlideRoleSchema = z.enum(["cover", "problem", "insight", "solution", "cta"]);
export type CarouselSlideRole = z.infer<typeof CarouselSlideRoleSchema>;
export const CAROUSEL_ROLES: CarouselSlideRole[] = ["cover", "problem", "insight", "solution", "cta"];

export const CarouselSlideSchema = z.object({
  role: CarouselSlideRoleSchema,
  title: z.string().min(3).max(90),
  body: z.string().max(280).default(""),
  stat: z.string().max(40).default(""),
});
export type CarouselSlide = z.infer<typeof CarouselSlideSchema>;

export const ImageSpecSchema = z.object({
  title: z.string().min(3).max(90),
  stat: z.string().max(40).default(""),
  subtext: z.string().max(140).default(""),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  /** 5-slide carousel (Cover → Problem → Insight → Solution → CTA).
   *  Optional so bundles created before carousels still parse; when absent,
   *  `carouselSlidesFor` derives the 5 slides from the bundle. */
  slides: z.array(CarouselSlideSchema).min(1).max(5).optional(),
});
export type ImageSpec = z.infer<typeof ImageSpecSchema>;

export const VideoScriptSchema = z.object({
  hookText: z.string().min(3).max(160),
  bulletPoints: z.array(z.string().min(3).max(160)).min(2).max(6),
  ctaText: z.string().min(3).max(160),
  theme: z.string().min(3).max(80),
  storyboard: z.array(z.object({
    seconds: z.string().min(1).max(20),
    visual: z.string().min(3).max(300),
    onScreenText: z.string().max(160),
    voiceover: z.string().max(400),
  })).min(2).max(8),
});
export type VideoScript = z.infer<typeof VideoScriptSchema>;

export const PublishResultSchema = z.object({
  platform: PlatformSchema,
  status: z.enum(["published", "failed", "skipped"]),
  postId: z.string().optional(),
  url: z.string().url().optional(),
  error: z.string().optional(),
  attemptedAt: z.string().datetime(),
  /** Posted, but incompletely (e.g. part of an X thread). */
  warning: z.string().optional(),
  /** First-comment (link) reply posted after the main post. Failure here never
   *  fails the post itself; the error is recorded instead. */
  firstCommentId: z.string().optional(),
  firstCommentError: z.string().optional(),
});
export type PublishResult = z.infer<typeof PublishResultSchema>;

/** Per-post engagement pulled by the weekly analytics sync. */
export const PostMetricsSchema = z.object({
  platform: PlatformSchema,
  postId: z.string().min(1),
  bundleId: z.string().uuid().optional(),
  likes: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  saves: z.number().int().min(0).default(0),
  views: z.number().int().min(0).default(0),
  /** Weighted engagement score used to rank winners (see analytics.ts). */
  engagementScore: z.number().min(0).default(0),
  fetchedAt: z.string().datetime(),
  /** When the platform/token could not return metrics at all. */
  unavailable: z.boolean().default(false),
});
export type PostMetrics = z.infer<typeof PostMetricsSchema>;

/** A winning pattern fed back into ideaGenNode so Gemini doubles down on
 *  what actually engaged, instead of guessing. */
export const WinningPatternSchema = z.object({
  pillar: PillarSchema,
  title: z.string().min(3).max(200),
  hook: z.string().min(3).max(280),
  platform: PlatformSchema,
  engagementScore: z.number().min(0),
  metrics: PostMetricsSchema,
  bundleId: z.string().uuid().optional(),
});
export type WinningPattern = z.infer<typeof WinningPatternSchema>;

export const BundleStatusSchema = z.enum([
  "pending_approval", "approved", "published", "partial_failed", "failed",
]);
export type BundleStatus = z.infer<typeof BundleStatusSchema>;

export const ContentBundleSchema = z.object({
  id: z.string().uuid(),
  status: BundleStatusSchema,
  profileSnapshot: SaaSProfileSchema,
  ideas: z.array(IdeaSchema).min(1).max(10),
  selectedIdea: IdeaSchema,
  drafts: DraftsSchema,
  imageSpec: ImageSpecSchema,
  videoScript: VideoScriptSchema,
  videoUrl: z.string().url().refine((u) => u.startsWith("https://"), "videoUrl must be HTTPS").optional(),
  enabledPlatforms: z.array(PlatformSchema).min(1),
  scheduledFor: z.string().datetime().optional(),
  publishResults: z.array(PublishResultSchema).default([]),
  retryCount: z.number().int().min(0).default(0),
  critiqueScore: z.number().min(0).max(100),
  critiqueFeedback: z.string().default(""),
  source: z.enum(["gemini", "mock"]).default("mock"),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ContentBundle = z.infer<typeof ContentBundleSchema>;

/** Derive the 5 carousel slides from a bundle when it has no stored slides. */
export function deriveCarouselSlides(bundle: Pick<ContentBundle, "imageSpec" | "selectedIdea" | "profileSnapshot" | "videoScript">): CarouselSlide[] {
  const p = bundle.profileSnapshot;
  const idea = bundle.selectedIdea;
  const pain = p.painPoints[0] ?? "The manual chase";
  const feature = p.features[0] ?? "One tracked workspace";
  const insight = idea.angle.slice(0, 280);
  return [
    { role: "cover", title: bundle.imageSpec.title, body: idea.hook.slice(0, 280), stat: bundle.imageSpec.stat },
    { role: "problem", title: `The problem: ${pain.slice(0, 70)}`, body: `For ${p.targetAudience.slice(0, 120)} — ${pain.slice(0, 140)}`, stat: "" },
    { role: "insight", title: "What actually works", body: insight, stat: "" },
    { role: "solution", title: `How ${p.name} helps`, body: feature.slice(0, 280), stat: "" },
    { role: "cta", title: bundle.videoScript.ctaText.slice(0, 90), body: p.tagline.slice(0, 280), stat: "" },
  ];
}

export function carouselSlidesFor(bundle: Pick<ContentBundle, "imageSpec" | "selectedIdea" | "profileSnapshot" | "videoScript">): CarouselSlide[] {
  return bundle.imageSpec.slides && bundle.imageSpec.slides.length > 0
    ? bundle.imageSpec.slides
    : deriveCarouselSlides(bundle);
}

/** Query params for one carousel slide on the /og-image edge route. */
export function slideOgParams(
  bundle: Pick<ContentBundle, "imageSpec" | "selectedIdea" | "profileSnapshot" | "videoScript">,
  format: "landscape" | "square" | "vertical",
  slideIndex: number,
): URLSearchParams {
  const slides = carouselSlidesFor(bundle);
  const slide = slides[Math.max(0, Math.min(slideIndex, slides.length - 1))] as CarouselSlide;
  return new URLSearchParams({
    format,
    slide: String(slideIndex + 1),
    total: String(slides.length),
    role: slide.role,
    title: slide.title,
    body: slide.body,
    stat: slide.stat,
    subtext: bundle.imageSpec.subtext,
    accent: bundle.imageSpec.accentColor,
    primary: bundle.profileSnapshot.brandColors.primary,
    secondary: bundle.profileSnapshot.brandColors.secondary,
    brand: bundle.profileSnapshot.name,
  });
}

export function imageUrlFor(bundle: Pick<ContentBundle, "imageSpec" | "profileSnapshot">,
  format: "landscape" | "square" | "vertical"): string | undefined {
  const base = process.env.SITE_URL?.replace(/\/$/, "");
  if (!base) return undefined;
  const q = new URLSearchParams({
    format,
    title: bundle.imageSpec.title,
    stat: bundle.imageSpec.stat,
    subtext: bundle.imageSpec.subtext,
    accent: bundle.imageSpec.accentColor,
    primary: bundle.profileSnapshot.brandColors.primary,
    secondary: bundle.profileSnapshot.brandColors.secondary,
    brand: bundle.profileSnapshot.name,
  });
  return `${base}/og-image?${q.toString()}`;
}

/** Absolute URLs for every carousel slide (same format for all slides). */
export function carouselImageUrls(
  bundle: Pick<ContentBundle, "imageSpec" | "selectedIdea" | "profileSnapshot" | "videoScript">,
  format: "landscape" | "square" | "vertical",
): string[] {
  const base = process.env.SITE_URL?.replace(/\/$/, "");
  if (!base) return [];
  const slides = carouselSlidesFor(bundle);
  return slides.map((_, i) => `${base}/og-image?${slideOgParams(bundle, format, i).toString()}`);
}
