import type { ContentBundle } from "@/lib/content-bundle";

export type Style = "explainer" | "demo";
export type Sfx = "whoosh" | "pop" | "click" | "tick" | "hit" | "chime" | "riser" | "shimmer";
export interface Plan {
  style: Style;
  duration: number;
  /** scene -> [start, length] in seconds */
  s: Record<string, [number, number]>;
  /** named beat times (absolute seconds) */
  t: Record<string, number>;
  /** start time of each feature card (explainer) */
  cards: number[];
  typing: number;
  vo: Array<{ key: string; at: number }>;
  sfx: Array<{ at: number; kind: Sfx; gain?: number }>;
}

/** What the voice says, in order. Keys are also used for the TTS files. */
export function voiceLines(b: ContentBundle, style: Style): Record<string, string> {
  const p = b.profileSnapshot, v = b.videoScript, f = v.bulletPoints.slice(0, 3);
  const lines: Record<string, string> = { hook: v.hookText };
  if (style === "explainer") { lines.pain = p.painPoints[0] ?? f[0]!; lines.meet = `Meet ${p.name}.`; }
  f.forEach((x, i) => { lines[`b${i}`] = x; });
  lines.cta = v.ctaText;
  return lines;
}

/** Without a voice, pace the film as if someone read each line. */
export const estimate = (text: string) => text.split(/\s+/).length / 2.6 + 0.3;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const typeTime = (text: string) => clamp(text.length / 14, 2.5, 5);

export function makePlan(b: ContentBundle, style: Style, d: Record<string, number>, withVoice: boolean): Plan {
  const lines = voiceLines(b, style), p = b.profileSnapshot;
  const dur = (k: string) => d[k] ?? estimate(lines[k] ?? "");
  const nf = Object.keys(lines).filter((k) => /^b\d/.test(k)).length;
  const plan: Plan = { style, duration: 0, s: {}, t: {}, cards: [], typing: 0, vo: [], sfx: [] };
  const vo = (key: string, at: number) => { if (withVoice && lines[key]) plan.vo.push({ key, at }); };
  const scene = (name: string, from: number, len: number): [number, number] => {
    plan.s[name] = [from, len];
    if (from > 0) plan.sfx.push({ at: from - 0.25, kind: "whoosh", gain: 0.9 });
    return plan.s[name]!;
  };
  const end = ([s, l]: [number, number]) => s + l - 0.5; // scenes overlap by 0.5 s

  if (style === "explainer") {
    const hook = scene("hook", 0, Math.max(5.5, 0.3 + dur("hook") + 1));
    vo("hook", 0.3);
    const pain = scene("pain", end(hook), Math.max(7.5, 2.7 + dur("pain") + 1.3));
    plan.t.veil = pain[0] + 2.4; vo("pain", pain[0] + 2.7);
    plan.sfx.push({ at: plan.t.veil, kind: "hit" });
    for (let i = 0; i < 8; i++) plan.sfx.push({ at: pain[0] + 0.5 + i * 0.12 + 0.5, kind: "pop", gain: 0.35 });
    const prompt = p.features[0] ?? p.tagline;
    plan.typing = typeTime(prompt);
    const ask = scene("ask", end(pain), Math.max(8, 2 + plan.typing + 2.4));
    vo("meet", ask[0] + 0.5);
    plan.t.type0 = ask[0] + 2; plan.t.send = plan.t.type0 + plan.typing + 0.4;
    for (let x = 0; x < plan.typing; x += 0.085) plan.sfx.push({ at: plan.t.type0 + x, kind: "tick", gain: 0.3 });
    plan.sfx.push({ at: plan.t.send, kind: "click" });
    let cum = 1.2; const feat0 = end(ask);
    for (let i = 0; i < nf; i++) {
      plan.cards.push(feat0 + cum);
      vo(`b${i}`, feat0 + cum + 0.3);
      plan.sfx.push({ at: feat0 + cum, kind: "pop" }, { at: feat0 + cum + 0.7, kind: "click", gain: 0.6 });
      cum += Math.max(0.9, dur(`b${i}`) + 0.35);
    }
    const feat = scene("feat", feat0, cum + 1.6);
    const cta = scene("cta", end(feat), Math.max(4.5, 0.6 + dur("cta") + 1.3));
    vo("cta", cta[0] + 0.6);
    plan.sfx.push({ at: cta[0] + 0.2, kind: "riser", gain: 0.6 });
    const fin = scene("end", end(cta), 4.5);
    plan.sfx.push({ at: fin[0] + 0.5, kind: "chime" });
    plan.duration = fin[0] + fin[1];
  } else {
    const intro = scene("intro", 0, Math.max(4.5, 0.4 + dur("hook") + 0.8));
    vo("hook", 0.5);
    plan.sfx.push({ at: 0.15, kind: "shimmer" }, { at: 1.9, kind: "pop" });
    plan.t.pick = 1.9 + 1.4; plan.sfx.push({ at: plan.t.pick, kind: "click" });
    const prompt = p.features[0] ?? p.tagline;
    plan.typing = typeTime(prompt);
    const ask = scene("ask", end(intro), Math.max(5, 1.6 + plan.typing + 1.2));
    plan.t.type0 = ask[0] + 1.4; plan.t.send = plan.t.type0 + plan.typing + 0.3;
    vo("b0", ask[0] + 0.5);
    for (let x = 0; x < plan.typing; x += 0.085) plan.sfx.push({ at: plan.t.type0 + x, kind: "tick", gain: 0.3 });
    plan.sfx.push({ at: plan.t.send, kind: "click" });
    const build = scene("build", end(ask), Math.max(5.5, 0.8 + dur("b1") + 1.4));
    vo("b1", build[0] + 0.6);
    plan.t.land = build[0] + 2.2; plan.sfx.push({ at: build[0] + 1.2, kind: "riser", gain: 0.5 }, { at: plan.t.land, kind: "hit", gain: 0.7 });
    const tweak = scene("tweak", end(build), Math.max(6, 0.8 + dur("b2") + 1.6));
    vo("b2", tweak[0] + 0.5);
    plan.t.edit0 = tweak[0] + 0.8; plan.t.recolor = tweak[0] + 0.8 + typeTime(b.videoScript.bulletPoints[2] ?? "x") * 0.6 + 1;
    plan.sfx.push({ at: plan.t.recolor, kind: "shimmer", gain: 0.8 });
    for (let x = 0; x < 2.2; x += 0.085) plan.sfx.push({ at: plan.t.edit0 + x, kind: "tick", gain: 0.3 });
    const fin = scene("end", end(tweak), Math.max(5, 0.6 + dur("cta") + 1.8));
    vo("cta", fin[0] + 0.6);
    plan.sfx.push({ at: fin[0] + 1.2, kind: "chime" });
    plan.duration = fin[0] + fin[1];
  }
  return plan;
}
