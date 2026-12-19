import type { ContentBundle } from "@/lib/content-bundle";
import type { Plan } from "./plan";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const short = (s: string) => s.replace(/[.,:;!?]+$/, "").split(/\s+/).slice(0, 3).join(" ");

/** Product-demo film: logo, chips + cursor, typed prompt, streaming code, 3D result, edit + recolor, end card. */
export function buildDemo(bundle: ContentBundle, P: Plan, vertical = false): string {
  const p = bundle.profileSnapshot, v = bundle.videoScript;
  const { accent, secondary, primary } = p.brandColors;
  const [W, H] = vertical ? [1080, 1920] : [1920, 1080];
  const chips = [...p.features, ...v.bulletPoints].slice(0, 5).map(short);
  const prompt = p.features[0] ?? p.tagline, tweak = v.bulletPoints[2] ?? v.bulletPoints[0]!;
  const T = P.t as Record<"pick" | "type0" | "send" | "land" | "edit0" | "recolor", number>;
  const s = P.s as Record<"intro" | "ask" | "build" | "tweak" | "end", [number, number]>;
  const btStart = s.build[0], btLen = s.tweak[0] + s.tweak[1] - s.build[0];
  const code = [`<section class="hero">`, `  <nav>${p.name}</nav>`, `  <h1>${p.tagline}</h1>`, `  <p>${v.bulletPoints[0]}</p>`,
    `  <a class="btn" href="#start">${v.ctaText}</a>`, `</section>`, `<section class="features">`,
    ...v.bulletPoints.slice(0, 3).map((b) => `  <article>${b}</article>`), `</section>`, `<style>`, `  .hero { background: linear-gradient(${accent}, ${secondary}); }`, `</style>`]
    .map((l) => esc(l).replace(/(&lt;\/?[a-z0-9]+)/g, `<b class="t">$1</b>`).replace(/(&quot;[^&]*&quot;)/g, `<b class="q">$1</b>`));
  const clip = (id: string, [a, d]: [number, number], track: number, inner: string) =>
    `<section id="${id}" class="clip scene" data-start="${a}" data-duration="${d}" data-track-index="${track}">${inner}</section>`;
  const mark = (id: string) => `<svg id="${id}" class="mark" viewBox="-50 -50 100 100">${Array.from({ length: 12 }, (_, i) =>
    `<ellipse cx="0" cy="-27" rx="4.5" ry="15" fill="var(--accent)" transform="rotate(${i * 30})"/>`).join("")}</svg>`;

  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=${W}, height=${H}"/>
<script src="./gsap.min.js"></script><script src="./CustomEase.min.js"></script>
<style>
@font-face{font-family:Inter;font-weight:500;src:url(./fonts/inter-500.woff2)}
@font-face{font-family:Inter;font-weight:800;src:url(./fonts/inter-800.woff2)}
:root{--accent:${accent};--second:${secondary};--u:1vmin}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#050507;font-family:Inter,sans-serif;color:#fff}
#root{position:relative;width:100%;height:100%;overflow:hidden;background:radial-gradient(ellipse at 50% -10%,${primary} 0%,#050507 62%)}
.glow{position:absolute;left:-20%;right:-20%;top:-35%;height:70%;background:radial-gradient(ellipse,var(--accent) 0%,transparent 65%);opacity:.55;filter:blur(6vmin)}
.scene{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;perspective:110vmin;overflow:hidden}
.mark{width:17vmin;height:17vmin;filter:drop-shadow(0 0 3vmin var(--accent))}
.name{font-weight:800;font-size:10vmin;letter-spacing:-.2vmin;text-shadow:0 0 5vmin var(--accent)}
.lock{display:flex;align-items:center;gap:3vmin}
.chips{position:relative;display:flex;flex-wrap:wrap;gap:2vmin;justify-content:center;max-width:90%;margin-top:6vmin}
.chip{padding:1.8vmin 3.2vmin;border-radius:5vmin;font-size:3vmin;font-weight:500;background:#ffffff14;border:.25vmin solid #ffffff30;box-shadow:0 0 3vmin #ffffff18 inset}
.cursor{position:absolute;width:4.5vmin;height:4.5vmin;left:0;top:0;filter:drop-shadow(0 .5vmin 1vmin #000)}
.prompt{width:86%;max-width:120vmin;min-height:24vmin;padding:4vmin;border-radius:3.4vmin;background:#0b0b10;border:.35vmin solid var(--accent);box-shadow:0 0 6vmin var(--accent),inset 0 0 4vmin #ff7a1a22;font-size:4.6vmin;font-weight:500;position:relative;text-align:left}
.prompt .plus{position:absolute;left:3vmin;bottom:2.4vmin;font-size:5vmin;opacity:.7}
.prompt .go{position:absolute;right:3vmin;bottom:3vmin;width:6.4vmin;height:6.4vmin;border-radius:1.8vmin;background:var(--accent);box-shadow:0 0 3vmin var(--accent)}
.code{position:absolute;left:5%;top:12%;width:56%;font:2.2vmin/1.45 ui-monospace,"DejaVu Sans Mono",monospace;color:#ffffffb0;white-space:pre;transform-origin:left center;filter:drop-shadow(0 0 1.2vmin var(--accent))}
.code b{font-weight:400}.t{color:var(--accent)}.q{color:#f9d88a}
.site{position:relative;width:${vertical ? "84vmin" : "100vmin"};height:${vertical ? "60vmin" : "62vmin"};border-radius:2.6vmin;overflow:hidden;--m1:${accent};--m2:#0a0a0f;
  background:linear-gradient(150deg,var(--m1),var(--m2) 70%);border:.3vmin solid var(--m1);box-shadow:0 0 8vmin var(--m1);text-align:left;padding:4vmin}
.site nav{display:flex;justify-content:space-between;font-size:2.2vmin;font-weight:800;opacity:.9}.site nav i{font-style:normal;font-weight:500;opacity:.7}
.site h1{font-size:${vertical ? "6.4vmin" : "7.6vmin"};line-height:1.08;margin-top:${vertical ? "9vmin" : "8vmin"};max-width:80%}
.site p{font-size:2.4vmin;margin-top:2.4vmin;opacity:.8;max-width:70%}
.site .btns{display:flex;gap:2vmin;margin-top:4vmin}.site .btns span{padding:1.4vmin 3vmin;border-radius:1.2vmin;font-size:2.1vmin;font-weight:800;background:#fff;color:#111}
.site .btns span+span{background:#0008;color:#fff}
.edit{position:absolute;bottom:6%;left:50%;width:84%;max-width:104vmin;min-height:11vmin;padding:3vmin;border-radius:3vmin;background:#0b0b10;border:.3vmin solid var(--accent);box-shadow:0 0 5vmin var(--accent);font-size:3.4vmin;font-weight:500;text-align:left}
.cta{font-weight:800;font-size:8vmin;text-shadow:0 0 4vmin var(--accent);margin-top:5vmin;text-align:center;max-width:88%}
.tag{font-size:3vmin;color:#ffffffb0;margin-top:2vmin;text-align:center}
.flash{position:absolute;inset:0;background:radial-gradient(circle,#fff8,var(--accent) 40%,transparent 70%);opacity:0;z-index:40;mix-blend-mode:screen}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${P.duration}" data-width="${W}" data-height="${H}">
<div class="glow"></div>
${clip("intro", s.intro, 0, `<div class="lock" id="lock">${mark("m1")}<div class="name">${esc(p.name)}</div></div>
<div class="chips" id="chips">${chips.map((c) => `<div class="chip">${esc(c)}</div>`).join("")}
<svg class="cursor" id="cursor" viewBox="0 0 24 24"><path d="M3 2l7 19 3-8 8-3z" fill="#fff" stroke="#000" stroke-width="1.2"/></svg></div>`)}
${clip("ask", s.ask, 1, `<div class="prompt" id="p1"><span id="t1"></span><div class="plus">+</div><div class="go" id="go"></div></div>`)}
${clip("bt", [btStart, btLen], 2, `<div class="code" id="code">${code.map((l) => `<div class="ln">${l}</div>`).join("")}</div>
<div class="site" id="site"><nav><span>${esc(p.name)}</span><i>Product &nbsp; Pricing &nbsp; Docs &nbsp; Contact</i></nav>
<h1>${esc(p.tagline)}</h1><p>${esc(v.bulletPoints[0]!)}</p><div class="btns"><span>${esc(short(v.ctaText))}</span><span>How it works</span></div></div>
<div class="edit" id="p2"><span id="t2"></span></div>`)}
${clip("end", s.end, 3, `<div class="lock" id="lock2">${mark("m2")}</div><div class="cta"><span id="t3"></span></div><div class="tag" id="tag">${esc(p.tagline)}</div>`)}
<div class="flash"></div>
</div>
<script>
const tl = gsap.timeline({ paused: true });
gsap.registerPlugin(CustomEase);
// Motion Design Skill (LottieFiles): MD3 curves. entrances decelerate, exits accelerate, ambient uses sine.
const E = { emph: CustomEase.create("emph", "0.05,0.7,0.1,1"), std: CustomEase.create("std", "0.2,0,0,1"),
  acc: CustomEase.create("acc", "0.3,0,1,1"), float: CustomEase.create("float", "0.4,0,0.2,1") };

const type = (id, text, at, dur) => { const o = { n: 0 };
  tl.to(o, { n: text.length, duration: dur, ease: "none", onUpdate: () => { document.getElementById(id).textContent = text.slice(0, Math.round(o.n)); } }, at); };
// scenes move as well as fade: enter decelerating from slightly large, exit accelerating (about 70% of the entrance)
const fade = (id, [a, d]) => { tl.fromTo(id, { opacity: 0, scale: 1.05, filter: "blur(10px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: 0.5, ease: E.emph }, a);
  tl.to(id, { opacity: 0, scale: 0.95, filter: "blur(8px)", duration: 0.35, ease: E.acc }, a + d - 0.4); };
const flash = (t) => tl.fromTo(".flash", { opacity: 0 }, { opacity: 0.75, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out" }, t);
tl.fromTo(".glow", { y: "-8%" }, { y: "8%", duration: ${P.duration}, ease: "sine.inOut" }, 0);
tl.to("#m1,#m2", { rotation: 360, duration: ${P.duration}, ease: "none" }, 0);
// --- intro: logo burst, then chips and a cursor that picks one
tl.fromTo("#m1", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.8, ease: E.emph }, 0.1);
tl.fromTo(".name", { x: -40, opacity: 0, filter: "blur(16px)" }, { x: 0, opacity: 1, filter: "blur(0px)", duration: 0.7, ease: E.emph }, 0.6);
tl.to("#lock", { y: "-18vmin", scale: 0.55, duration: 0.7, ease: E.float }, 1.5);
const chips = gsap.utils.toArray(".chip");
tl.fromTo(chips, { x: 400, opacity: 0, filter: "blur(14px)", rotationY: 70 }, { x: 0, opacity: 1, filter: "blur(0px)", rotationY: 0, duration: 0.7, ease: E.emph, stagger: 0.09 }, 1.8);
const target = chips[Math.min(2, chips.length - 1)];
const cx = target.offsetLeft + target.offsetWidth * 0.55, cy = target.offsetTop + target.offsetHeight * 0.55;
tl.fromTo("#cursor", { x: cx + 500, y: cy + 380, opacity: 0 }, { x: cx, y: cy, opacity: 1, duration: ${T.pick} - 2.4, ease: "power2.inOut" }, 2.3);
tl.to("#cursor", { scale: 0.8, duration: 0.1, yoyo: true, repeat: 1 }, ${T.pick});
tl.to(target, { backgroundColor: "${accent}", borderColor: "${accent}", boxShadow: "0 0 4vmin ${accent}", duration: 0.2 }, ${T.pick});
chips.forEach((c, i) => tl.to(c, { y: (i % 2 ? -1 : 1) * 6, duration: 2.2, ease: "sine.inOut", yoyo: true, repeat: 1 }, 2.6 + i * 0.15));
// --- ask: prompt rises and types
fade("#ask", ${JSON.stringify(s.ask)}); fade("#intro", ${JSON.stringify(s.intro)});
flash(${s.ask[0] - 0.2});
tl.fromTo("#p1", { y: 380, rotationX: 40, opacity: 0 }, { y: 0, rotationX: 0, opacity: 1, duration: 0.9, ease: E.emph }, ${s.ask[0] + 0.3});
type("t1", ${JSON.stringify(prompt)}, ${T.type0}, ${P.typing});
tl.fromTo("#go", { scale: 1 }, { keyframes: [{ scale: 0.9, duration: 0.08 }, { scale: 1.12, duration: 0.12 }, { scale: 1, duration: 0.2 }], ease: E.std }, ${T.send});
tl.to("#p1", { y: -240, opacity: 0, scale: 0.92, duration: 0.35, ease: E.acc }, ${T.send + 0.5});
// --- build + tweak: code streams, the result flies in, an edit recolors it
fade("#bt", ${JSON.stringify([btStart, btLen])});
flash(${btStart - 0.2});
tl.fromTo("#code", { rotationY: 28, rotationX: 8, x: -80 }, { rotationY: 22, rotationX: 4, x: 0, duration: ${T.land - btStart + 1}, ease: "none" }, ${btStart});
tl.fromTo(".ln", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.25, ease: E.std, stagger: 0.05 }, ${btStart + 0.4});
tl.to("#code", { opacity: 0, x: -120, duration: 0.6 }, ${T.land});
tl.fromTo("#site", { z: -1400, rotationY: -55, rotationX: 20, opacity: 0, filter: "blur(18px)" },
  { z: 0, rotationY: -14, rotationX: 5, opacity: 1, filter: "blur(0px)", duration: 1.1, ease: E.emph }, ${T.land - 0.5});
tl.to("#site", { rotationY: -8, rotationX: 3, duration: ${s.tweak[0] + s.tweak[1] - T.land}, ease: "sine.inOut" }, ${T.land + 0.6});
tl.to("#site", { y: "-9vmin", scale: 0.86, duration: 0.8, ease: E.float }, ${T.edit0 - 0.3});
tl.fromTo("#p2", { xPercent: -50, y: 240, opacity: 0 }, { xPercent: -50, y: 0, opacity: 1, duration: 0.6, ease: E.emph }, ${T.edit0 - 0.2});
type("t2", ${JSON.stringify(tweak)}, ${T.edit0}, ${(T.recolor - T.edit0 - 0.8).toFixed(2)});
tl.to("#site", { "--m1": "${secondary}", duration: 0.9, ease: E.float }, ${T.recolor});
flash(${T.recolor - 0.05});
tl.to("#p2", { y: 240, opacity: 0, duration: 0.35, ease: E.acc }, ${T.recolor + 1.2});
// --- end card
fade("#end", ${JSON.stringify(s.end)});
flash(${s.end[0] - 0.2});
tl.fromTo("#m2", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.9, ease: E.emph }, ${s.end[0] + 0.3});
type("t3", ${JSON.stringify(v.ctaText)}, ${s.end[0] + 0.9}, ${Math.max(1.2, Math.min(2.5, v.ctaText.length / 14)).toFixed(2)});
tl.to("#m2", { scale: 1.06, duration: 2, ease: "sine.inOut", yoyo: true, repeat: 1 }, ${s.end[0] + 1.3});
tl.fromTo("#tag", { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8 }, ${s.end[0] + 2.4});
window.__timelines = window.__timelines || {};
window.__timelines["main"] = tl;
tl.seek(0);
</script></body></html>`;
}
