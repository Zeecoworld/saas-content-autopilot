import type { ContentBundle, Platform } from "../content-bundle";

/** Auto-UTM tagging: every CTA link the app publishes (first comment) gets
 *  `?utm_source=<platform>&utm_medium=organic&utm_campaign=<pillar>_<idea-slug>`
 *  so analytics can attribute signups to a platform + pillar, not just likes.
 *  Existing query params are preserved; UTM params are (re)set, never duplicated. */

export function slugify(text: string): string {
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || "idea";
}

export function withUtm(
  baseUrl: string,
  platform: Platform,
  pillar: string,
  ideaSlug?: string,
): string {
  const url = new URL(baseUrl);
  url.searchParams.set("utm_source", platform);
  url.searchParams.set("utm_medium", "organic");
  url.searchParams.set("utm_campaign", ideaSlug ? `${pillar}_${ideaSlug}` : pillar);
  return url.toString();
}

export function utmUrlFor(bundle: ContentBundle, platform: Platform): string {
  return withUtm(
    bundle.profileSnapshot.ctaUrl,
    platform,
    bundle.selectedIdea.pillar,
    slugify(bundle.selectedIdea.title),
  );
}

/** The first-comment text posted after a main post succeeds. Keep it short:
 *  the link lives here, never in the main post body (reach + X cost). */
export function firstCommentText(bundle: ContentBundle, platform: Platform): string {
  return `Learn more here: ${utmUrlFor(bundle, platform)}`;
}

/** Strip http(s) URLs from main-post copy so the post itself stays link-free.
 *  The CTA link is posted as the first comment instead (see publishers/index). */
export function stripLinks(text: string): string {
  return text
    .replace(/https?:\/\/[^\s)]+/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}
