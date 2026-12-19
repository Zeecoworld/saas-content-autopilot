import type { ContentBundle } from "@/lib/content-bundle";
import type { Plan } from "./plan";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const words = (s: string) => esc(s).split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(" ");

/** HyperFrames composition (HTML + seekable GSAP) for one bundle. Sizes use vmin,
 *  so the same layout works landscape (1920x1080) and vertical (1080x1920). */
export function buildExplainer(bundle: ContentBundle, P: Plan, vertical = false): string {
  const p = bundle.profileSnapshot, v = bundle.videoScript;
  const { accent, secondary, primary } = p.brandColors;
  const [W, H] = vertical ? [1080, 1920] : [1920, 1080];
  const pain = p.painPoints[0] ?? v.bulletPoints[0] ?? "";
  const feats = v.bulletPoints.slice(0, 3);
  const prompt = p.features[0] ?? p.tagline;
  // [start, length]; scenes overlap by 0.5 s under a pixel wipe
  const S = P.s as Record<"hook" | "pain" | "ask" | "feat" | "cta" | "end", [number, number]>;
  const duration = P.duration, PT = P.t as Record<"send", number>;
  const cells = Array.from({ length: 96 }, (_, i) => `<i data-i="${i}"></i>`).join("");
  const clip = (id: string, [s, d]: readonly [number, number], track: number, inner: string) =>
    `<section id="${id}" class="clip scene" data-start="${s}" data-duration="${d}" data-track-index="${track}">${inner}</section>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=${W}, height=${H}"/>
<script src="./gsap.min.js"></script><script src="./CustomEase.min.js"></script>
<style>
@font-face{font-family:Inter;font-weight:500;src:url(./fonts/inter-500.woff2)}
@font-face{font-family:Inter;font-weight:800;src:url(./fonts/inter-800.woff2)}
:root{--accent:${accent};--second:${secondary};--primary:${primary};--u:1vmin}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#000;font-family:Inter,sans-serif;color:#fff}
#root{position:relative;width:100%;height:100%;overflow:hidden}
.scene{position:absolute;inset:0;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;perspective:120vmin}
.big{font-weight:800;font-size:7.4vmin;line-height:1.15;max-width:86%;text-shadow:0 0 4vmin currentColor}
.w{display:inline-block;will-change:transform,filter}
#hook{background:radial-gradient(circle at 50% 120%,var(--primary),#050505 70%)}
.bug{position:absolute;top:4vmin;left:4vmin;font-weight:800;font-size:3vmin;letter-spacing:.3vmin;color:var(--accent)}
.dots{position:absolute;inset:-10%;background-image:radial-gradient(var(--accent) 12%,transparent 14%);background-size:5vmin 5vmin;opacity:.35}
#pain{background:linear-gradient(135deg,#0a0a0a,#3a0d08)}
.win{position:absolute;width:30vmin;height:20vmin;border-radius:1.6vmin;background:#f3f3f3;box-shadow:0 3vmin 6vmin #0008;overflow:hidden}
.win b{display:block;height:3.4vmin;background:var(--accent)}
.win u{display:block;height:1vmin;margin:1.6vmin 2vmin 0;border-radius:1vmin;background:#bbb}
.veil{position:absolute;left:0;right:0;top:34%;height:32%;background:#000b;display:flex;align-items:center;justify-content:center}
#ask{background:linear-gradient(160deg,#000,#12121a)}
.brand{font-weight:800;font-size:9vmin;margin-bottom:5vmin;text-shadow:0 0 5vmin var(--accent)}
.box{width:86%;max-width:110vmin;min-height:25vmin;background:#fff;color:#16161c;border-radius:3vmin;padding:4vmin;text-align:left;font-size:3.6vmin;font-weight:500;position:relative;box-shadow:0 0 8vmin var(--accent)}
.send{position:absolute;right:3vmin;bottom:3vmin;width:6vmin;height:6vmin;border-radius:1.6vmin;background:var(--accent)}
#feat{background:linear-gradient(160deg,#fff,#ffd9cf);color:#101014}
#feat .big{font-size:5vmin;color:var(--second);text-shadow:none;margin-bottom:5vmin}
.row{display:flex;gap:3vmin;flex-direction:${vertical ? "column" : "row"}}
.card{width:${vertical ? "78vmin" : "36vmin"};min-height:${vertical ? "26vmin" : "38vmin"};background:#101014;color:#fff;border-radius:3vmin;padding:3vmin;box-shadow:0 0 5vmin var(--accent);font-size:2.8vmin;font-weight:500;display:flex;flex-direction:column;align-items:center;gap:2vmin;backface-visibility:hidden}
.card svg{width:9vmin;height:9vmin}
#cta{background:linear-gradient(135deg,var(--accent),var(--second))}
.ring{position:absolute;width:30vmin;height:30vmin;border:.6vmin solid #fff;border-radius:50%}
#end{background:#000}
.tag{margin-top:3vmin;font-size:3.4vmin;font-weight:500;color:var(--accent)}
.sweep{position:absolute;top:0;bottom:0;left:0;width:20%;background:linear-gradient(90deg,transparent,#fff5,transparent);transform:skewX(-20deg)}
#wipe{position:absolute;inset:0;display:grid;grid-template-columns:repeat(12,1fr);grid-template-rows:repeat(8,1fr);pointer-events:none;z-index:50}
#wipe i{background:var(--accent);opacity:0;transform:scale(0)}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${W}" data-height="${H}">
${clip("hook", S.hook, 0, `<div class="dots"></div><div class="bug">${esc(p.name)}</div><h1 class="big">${words(v.hookText)}</h1>`)}
${clip("pain", S.pain, 1, `${Array.from({ length: 8 }, (_, i) =>
  `<div class="win" data-i="${i}"><b></b><u style="width:70%"></u><u style="width:50%"></u><u style="width:80%"></u><u style="width:40%"></u></div>`).join("")}
<div class="veil"><h2 class="big" style="color:var(--accent);font-size:6vmin">${words(pain)}</h2></div>`)}
${clip("ask", S.ask, 2, `<div class="brand">${esc(p.name)}</div><div class="box"><span id="typed"></span><div class="send"></div></div>`)}
${clip("feat", S.feat, 3, `<h2 class="big">${words(p.tagline)}</h2><div class="row">${feats.map((f) =>
  `<div class="card"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" fill="none" stroke="var(--accent)" stroke-width="3"/><path class="tick" d="M14 27l8 8 16-18" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="40" stroke-dashoffset="40"/></svg><span>${esc(f)}</span></div>`).join("")}</div>`)}
${clip("cta", S.cta, 4, `<div class="ring"></div><div class="ring"></div><div class="ring"></div><h1 class="big">${words(v.ctaText)}</h1>`)}
${clip("end", S.end, 5, `<div class="brand" style="font-size:13vmin;margin:0">${esc(p.name).split("").map((c) => `<span class="w">${c === " " ? "&nbsp;" : c}</span>`).join("")}</div><div class="tag">${esc(p.tagline)}</div><div class="sweep"></div>`)}
<div id="wipe">${cells}</div>
</div>
<script>
const tl = gsap.timeline({ paused: true });
gsap.registerPlugin(CustomEase);
// Motion Design Skill (LottieFiles): MD3 curves. entrances decelerate, exits accelerate, ambient uses sine.
const E = { emph: CustomEase.create("emph", "0.05,0.7,0.1,1"), std: CustomEase.create("std", "0.2,0,0,1"),
  acc: CustomEase.create("acc", "0.3,0,1,1"), float: CustomEase.create("float", "0.4,0,0.2,1") };

const $$ = (s) => gsap.utils.toArray(s);
// kinetic words: fly up out of blur, one after another
// (total stagger is capped near 0.6 s, as the motion skill recommends for hero text)
const kinetic = (scope, t) => { const n = $$(scope + " .w").length;
  tl.fromTo(scope + " .w", { y: 80, opacity: 0, filter: "blur(18px)", rotationX: -70 },
    { y: 0, opacity: 1, filter: "blur(0px)", rotationX: 0, duration: 0.7, ease: "expo.out", stagger: Math.min(0.11, 0.6 / Math.max(1, n - 1)) }, t); };
// pixel wipe: cells pop in on a diagonal, then dissolve out
const wipe = (t) => {
  const c = $$("#wipe i"), d = (el) => ((el.dataset.i % 12) + Math.floor(el.dataset.i / 12)) * 0.03;
  c.forEach((el) => {
    tl.fromTo(el, { scale: 0, opacity: 0 }, { scale: 1.05, opacity: 1, duration: 0.25, ease: "power2.in" }, t + d(el));
    tl.to(el, { scale: 0, opacity: 0, duration: 0.25, ease: "power2.out" }, t + 0.5 + d(el));
  });
};
// hook
tl.fromTo(".dots", { backgroundPosition: "0 0", scale: 1.15 }, { backgroundPosition: "0 -20vmin", scale: 1, duration: ${S.hook[1] + 1}, ease: "none" }, 0);
kinetic("#hook", 0.2);
tl.fromTo("#hook .big", { scale: 1 }, { scale: 1.06, duration: 4, ease: "sine.inOut" }, 1.4);
wipe(${S.pain[0] - 0.2});
// pain: windows tumble in from depth, then the statement slams down
$$("#pain .win").forEach((el, i) => {
  const x = ((i * 37) % 70) + 4, y = ((i * 53) % 65) + 2, t = ${S.pain[0] + 0.5} + i * 0.12;
  tl.set(el, { left: x + "%", top: y + "%" }, 0);
  tl.fromTo(el, { z: -900, rotationY: 60, rotationZ: (i % 3 - 1) * 25, opacity: 0, filter: "blur(14px)" },
    { z: 0, rotationY: (i % 2 ? -12 : 12), rotationZ: (i % 3 - 1) * 7, opacity: 0.85, filter: "blur(0px)", duration: 0.8, ease: "back.out(1.4)" }, t);
  tl.to(el, { y: (i % 2 ? -1 : 1) * 24, duration: 3, ease: "sine.inOut" }, t + 0.8);
});
tl.fromTo("#pain .veil", { scaleY: 0 }, { scaleY: 1, duration: 0.4, ease: "power3.out" }, ${S.pain[0] + 2.4});
kinetic("#pain .veil", ${S.pain[0] + 2.7});
tl.fromTo("#pain .veil", { x: 0 }, { x: 8, duration: 0.06, repeat: 5, yoyo: true }, ${S.pain[0] + 3.6});
wipe(${S.ask[0] - 0.2});
// ask: brand drops in, prompt box rises, text types itself
tl.fromTo("#ask .brand", { y: -200, opacity: 0, filter: "blur(20px)" }, { y: 0, opacity: 1, filter: "blur(0px)", duration: 0.9, ease: "power4.out" }, ${S.ask[0] + 0.4});
tl.fromTo("#ask .box", { y: 360, opacity: 0, rotationX: 35 }, { y: 0, opacity: 1, rotationX: 0, duration: 0.9, ease: "back.out(1.3)" }, ${S.ask[0] + 0.9});
const full = ${JSON.stringify(prompt)}, typing = { n: 0 };
tl.to(typing, { n: full.length, duration: ${P.typing}, ease: "none", onUpdate: () => { document.getElementById("typed").textContent = full.slice(0, Math.round(typing.n)) + (typing.n < full.length ? "▍" : ""); } }, ${S.ask[0] + 2});
tl.fromTo("#ask .send", { scale: 1 }, { scale: 1.25, duration: 0.3, yoyo: true, repeat: 3 }, ${PT.send});
wipe(${S.feat[0] - 0.2});
// features: cards flip up one by one and draw their check mark
kinetic("#feat > .big", ${S.feat[0] + 0.3});
$$("#feat .card").forEach((el, i) => {
  const t = ${JSON.stringify(P.cards)}[i];
  tl.fromTo(el, { y: 360, rotationX: -80, opacity: 0 }, { y: 0, rotationX: 0, opacity: 1, duration: 0.9, ease: "back.out(1.2)" }, t);
  // staging: earlier cards step back so the newest one is the hero
  if (i > 0) tl.to($$("#feat .card").slice(0, i), { opacity: 0.78, scale: 0.97, duration: 0.3, ease: E.std }, t);
  if (i === $$("#feat .card").length - 1) tl.to("#feat .card", { opacity: 1, scale: 1, duration: 0.5, ease: E.std }, t + 1.4);
  tl.to(el.querySelector(".tick"), { strokeDashoffset: 0, duration: 0.5, ease: "power2.out" }, t + 0.7);
  tl.to(el, { y: -14, duration: 1.6, yoyo: true, repeat: 1, ease: "sine.inOut" }, t + 1.4);
});
wipe(${S.cta[0] - 0.2});
// cta: rings pulse outward behind a punchy headline
$$("#cta .ring").forEach((el, i) => tl.fromTo(el, { scale: 0.2, opacity: 0.9 }, { scale: 9, opacity: 0, duration: 2.2, ease: "power2.out", repeat: 1 }, ${S.cta[0] + 0.2} + i * 0.45));
kinetic("#cta", ${S.cta[0] + 0.3});
wipe(${S.end[0] - 0.2});
// end card: letters rise, light sweeps across, tagline fades in
tl.fromTo("#end .brand .w", { y: 160, opacity: 0, scale: 0.4 }, { y: 0, opacity: 1, scale: 1, duration: 0.7, ease: "back.out(2)", stagger: 0.06 }, ${S.end[0] + 0.4});
tl.fromTo("#end .sweep", { xPercent: -150 }, { xPercent: 650, duration: 1.2, ease: "power2.inOut" }, ${S.end[0] + 1.4});
tl.fromTo("#end .tag", { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: "power3.out" }, ${S.end[0] + 1.6});
window.__timelines = window.__timelines || {};
window.__timelines["main"] = tl;
tl.seek(0);
</script></body></html>`;
  return html;
}

import { buildDemo } from "./demo";
import { makePlan, type Style } from "./plan";

/** Alternate styles by bundle so a feed does not repeat itself; VIDEO_STYLE forces one. */
export function pickStyle(bundle: ContentBundle, forced = process.env.VIDEO_STYLE): Style {
  if (forced === "explainer" || forced === "demo") return forced;
  return parseInt(bundle.id.replace(/-/g, "").slice(-2), 16) % 2 === 0 ? "explainer" : "demo";
}
export const buildFilm = (bundle: ContentBundle, plan: Plan, vertical = false) =>
  plan.style === "demo" ? buildDemo(bundle, plan, vertical) : buildExplainer(bundle, plan, vertical);
export { makePlan };
