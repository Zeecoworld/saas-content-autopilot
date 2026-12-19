// Netlify Edge Function (Deno runtime) — excluded from the Node tsconfig.
// Satori via og_edge: flexbox-only CSS, no grid.
//
// Renders one social graphic, or one slide of a 5-slide carousel:
//   ?format=landscape|square|vertical   (1200x630 / 1080x1080 / 1080x1920)
//   ?slide=1..5   ?total=5   ?role=cover|problem|insight|solution|cta
//   ?title=…   ?body=…   ?stat=…   ?subtext=…   ?brand=…   ?primary/secondary/accent=#…
// Without ?slide the single-image props (title/stat/subtext) are rendered.
// With ?slide, the slide's title/body are the hero text and a "1/5 · COVER"
// badge is shown, so each carousel slide is visibly distinct.
import { ImageResponse } from "https://deno.land/x/og_edge@0.0.6/mod.ts";

const SIZES: Record<string, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
  vertical: { width: 1080, height: 1920 },
};
const hex = (v: string | null, fallback: string) =>
  v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
const ROLE_LABELS: Record<string, string> = {
  cover: "COVER", problem: "PROBLEM", insight: "INSIGHT", solution: "SOLUTION", cta: "CTA",
};
const clampInt = (v: string | null, min: number, max: number, fallback: number) => {
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const q = url.searchParams;
  const size = SIZES[q.get("format") ?? "landscape"] ?? SIZES.landscape;
  const slide = clampInt(q.get("slide"), 1, 5, 0); // 0 = single image, no slide
  const total = clampInt(q.get("total"), 1, 5, slide ? 5 : 0);
  const role = (q.get("role") ?? "").toLowerCase();
  const title = (q.get("title") ?? "Your headline here").slice(0, 90);
  const body = (q.get("body") ?? "").slice(0, 280);
  const stat = (q.get("stat") ?? "").slice(0, 40);
  const subtext = (q.get("subtext") ?? "").slice(0, 140);
  const brand = (q.get("brand") ?? "").slice(0, 40);
  const primary = hex(q.get("primary"), "#111827");
  const secondary = hex(q.get("secondary"), "#4F46E5");
  const accent = hex(q.get("accent"), "#F59E0B");
  const big = size.height > size.width ? 92 : size.width === size.height ? 84 : 72;
  const badge = slide > 0 ? `${slide}/${total || 5}${role ? ` · ${ROLE_LABELS[role] ?? role.toUpperCase()}` : ""}` : "";
  const heroBody = body || subtext;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column",
        justifyContent: "space-between", padding: 64, color: "#FFFFFF",
        backgroundImage: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
        fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: accent, display: "flex" }} />
          <div style={{ marginLeft: 16, fontSize: 34, fontWeight: 700, display: "flex" }}>{brand}</div>
          {badge ? (
            <div style={{ marginLeft: "auto", fontSize: 28, fontWeight: 700, color: accent, display: "flex" }}>{badge}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {stat ? (
            <div style={{ fontSize: 120, fontWeight: 800, color: accent, display: "flex" }}>{stat}</div>
          ) : null}
          <div style={{ fontSize: big, fontWeight: 800, lineHeight: 1.08, display: "flex" }}>{title}</div>
          {heroBody ? (
            <div style={{ marginTop: 28, fontSize: 36, lineHeight: 1.3, opacity: 0.88, display: "flex" }}>{heroBody}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", height: 14, borderRadius: 7, backgroundColor: accent }} />
      </div>
    ),
    { ...size },
  );
}
