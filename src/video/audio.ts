import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import type { ContentBundle } from "@/lib/content-bundle";
import { type Plan, type Sfx, voiceLines } from "./plan";

export const SR = 44100;
/** Text -> mono Float32 samples at 44.1 kHz, or null if there is no voice. */
export type Tts = (text: string) => Promise<Float32Array | null>;

// ---------- voiceover (Gemini TTS) ----------
function pcmToFloat(buf: Buffer, rate: number): Float32Array {
  let off = 0;
  if (buf.subarray(0, 4).toString() === "RIFF") { const i = buf.indexOf("data"); off = i >= 0 ? i + 8 : 44; }
  const n = Math.floor((buf.length - off) / 2), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(off + i * 2) / 32768;
  const out = new Float32Array(Math.floor((n * SR) / rate)); // linear resample
  for (let i = 0; i < out.length; i++) {
    const p = (i * rate) / SR, a = Math.floor(p), f = p - a;
    out[i] = (x[a] ?? 0) * (1 - f) + (x[a + 1] ?? x[a] ?? 0) * f;
  }
  return out;
}
function trim(x: Float32Array): Float32Array {
  let a = 0, b = x.length;
  while (a < b && Math.abs(x[a]!) < 0.01) a++;
  while (b > a && Math.abs(x[b - 1]!) < 0.01) b--;
  return x.subarray(Math.max(0, a - 800), Math.min(x.length, b + 1600));
}

export function geminiTts(): Tts | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || process.env.VIDEO_VOICEOVER === "off") return null;
  const models = [process.env.GEMINI_TTS_MODEL, "gemini-2.5-flash-preview-tts", "gemini-2.5-flash-tts"].filter(Boolean) as string[];
  let working: string | undefined;
  return async (text) => {
    let last = "";
    for (const model of working ? [working] : models) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.GEMINI_VOICE ?? "Kore" } } } } }),
      });
      if (!res.ok) { last = `${model}: HTTP ${res.status}`; continue; }
      const part = ((await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data: string; mimeType?: string } }> } }> })
        .candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
      if (!part) { last = `${model}: no audio returned`; continue; }
      working = model;
      return trim(pcmToFloat(Buffer.from(part.data, "base64"), Number(/rate=(\d+)/.exec(part.mimeType ?? "")?.[1] ?? 24000)));
    }
    console.warn(`Voiceover unavailable (${last}); continuing with music only`);
    return null;
  };
}

/** Voice for every line; if any line fails the film goes without voice. */
export async function recordVoice(b: ContentBundle, style: Plan["style"], tts: Tts | null): Promise<Record<string, Float32Array>> {
  const out: Record<string, Float32Array> = {};
  if (!tts) return out;
  for (const [key, text] of Object.entries(voiceLines(b, style))) {
    const clip = await tts(text);
    if (!clip) return {};
    out[key] = clip;
  }
  return out;
}

// ---------- synthesis: sound effects and music ----------
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const env = (i: number, n: number, a = 0.01, r = 0.5) => Math.min(i / (a * SR), 1) * Math.exp((-3 * i) / (n * r));
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export function sfx(kind: Sfx): Float32Array {
  const mk = (sec: number, f: (t: number, i: number, n: number) => number) => {
    const n = Math.floor(sec * SR), x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = f(i / SR, i, n);
    return x;
  };
  let lp = 0;
  switch (kind) {
    case "whoosh": return mk(0.9, (t, i, n) => { const k = i / n, c = 0.01 + 0.45 * Math.sin(Math.PI * k) ** 2;
      lp += c * (rnd() - lp); return lp * 2.2 * Math.sin(Math.PI * k) ** 1.5; });
    case "pop": return mk(0.14, (t, i, n) => Math.sin(2 * Math.PI * (500 + 700 * Math.exp(-t * 30)) * t) * env(i, n, 0.002, 0.35) * 0.6);
    case "click": return mk(0.06, (t, i, n) => (rnd() * 0.5 + Math.sin(2 * Math.PI * 2200 * t)) * env(i, n, 0.0005, 0.12) * 0.5);
    case "tick": return mk(0.03, (t, i, n) => { const v = rnd(); const o = v - lp; lp = v; return o * env(i, n, 0.0003, 0.2) * 0.8; });
    case "hit": return mk(0.7, (t, i, n) => (Math.sin(2 * Math.PI * (45 + 90 * Math.exp(-t * 18)) * t) + rnd() * Math.exp(-t * 40) * 0.6) * env(i, n, 0.002, 0.5) * 0.9);
    case "chime": return mk(2.2, (t, i, n) => [784, 1175, 1568, 2349].reduce((a, f, j) => a + Math.sin(2 * Math.PI * f * t) / (j + 1), 0) * env(i, n, 0.003, 0.7) * 0.28);
    case "riser": return mk(1.6, (t, i, n) => { const k = i / n; lp += (0.01 + 0.4 * k * k) * (rnd() - lp);
      return (lp * 2 + Math.sin(2 * Math.PI * (200 + 1800 * k * k) * t) * 0.25) * k ** 1.5 * (1 - 0.0 * k); });
    case "shimmer": return mk(1.4, (t, i, n) => [1318, 1760, 2093, 2637].reduce((a, f, j) =>
      a + Math.sin(2 * Math.PI * f * t + j) * Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t / 1.4 * 1.3 - j * 0.08)))), 0) * 0.12 * env(i, n, 0.05, 1));
  }
}

/** A short original track: pad + bass + pulse. Tempo and mood follow the video style. */
export function music(seconds: number, style: Plan["style"]): Float32Array {
  const n = Math.ceil(seconds * SR), x = new Float32Array(n);
  const bpm = style === "explainer" ? 112 : 84, beat = 60 / bpm;
  const roots = style === "explainer" ? [57, 53, 48, 55] : [50, 46, 53, 48]; // Am F C G / Dm Bb F C
  const minor = style === "explainer" ? [true, false, false, false] : [true, false, false, false];
  const lpState = [0, 0];
  for (let i = 0; i < n; i++) {
    const t = i / SR, bi = Math.floor(t / beat), bar = Math.floor(bi / 4), bt = (t % (beat * 4)) / (beat * 4);
    const r = roots[bar % 4]!, third = minor[bar % 4] ? 3 : 4;
    const padEnv = Math.min(1, bt * 8) * Math.min(1, (1 - bt) * 6);
    let pad = 0;
    for (const m of [r, r + third, r + 7, r + 12]) for (const d of [-0.003, 0.003]) {
      const f = hz(m) * (1 + d); pad += Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t);
    }
    lpState[0]! += 0.06 * (pad - lpState[0]!); // soften
    const inBeat = (t % beat) / beat;
    const bass = Math.sin(2 * Math.PI * hz(r - 12) * t) * (inBeat < 0.9 ? 1 : 0) * (bi % 2 === 0 ? 1 : 0.5);
    const kick = style === "explainer" || bi % 4 === 0 ? Math.sin(2 * Math.PI * (48 + 90 * Math.exp(-inBeat * 14)) * inBeat * beat) * Math.exp(-inBeat * 9) : 0;
    const eighth = (t % (beat / 2)) / (beat / 2), step = Math.floor(t / (beat / 2));
    const arpN = [0, third, 7, 12, 7, third][step % 6]!;
    const arp = style === "explainer" ? Math.sin(2 * Math.PI * hz(r + 12 + arpN) * t) * Math.exp(-eighth * 6) * 0.5 : 0;
    const hat = style === "explainer" && step % 2 === 1 ? (rnd() - 0.7 * lpState[1]!) * Math.exp(-eighth * 25) * 0.25 : 0;
    lpState[1] = rnd();
    x[i] = lpState[0]! * 0.14 * padEnv + bass * 0.22 + kick * (style === "explainer" ? 0.5 : 0.28) + arp * 0.14 + hat * 0.3;
  }
  const fade = 2 * SR;
  for (let i = 0; i < Math.min(SR / 2, n); i++) x[i]! *= i / (SR / 2);
  for (let i = 0; i < Math.min(fade, n); i++) x[n - 1 - i]! *= i / fade;
  return x;
}

// ---------- mix and mux ----------
export function mixdown(plan: Plan, voice: Record<string, Float32Array>): Float32Array {
  const n = Math.ceil(plan.duration * SR), out = new Float32Array(n), vo = new Float32Array(n);
  for (const { key, at } of plan.vo) vo.set(voice[key]!.subarray(0, Math.max(0, n - Math.floor(at * SR))), Math.floor(at * SR));
  // music ducks while the voice speaks
  const bed = music(plan.duration, plan.style), win = Math.floor(0.05 * SR);
  let level = 0;
  for (let i = 0; i < n; i++) {
    level += (Math.min(1, Math.abs(vo[i]!) * 6) - level) * (Math.abs(vo[i]!) * 6 > level ? 0.002 : 0.00012);
    out[i] = bed[i]! * (0.9 - 0.62 * level) + vo[i]! * 1.0;
  }
  void win;
  const cache = new Map<Sfx, Float32Array>();
  for (const { at, kind, gain = 1 } of plan.sfx) {
    const s = cache.get(kind) ?? sfx(kind); cache.set(kind, s);
    const o = Math.floor(at * SR);
    for (let i = 0; i < s.length && o + i < n; i++) if (o + i >= 0) out[o + i]! += s[i]! * gain * 0.55;
  }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]!));
  const g = peak > 0 ? 0.89 / peak : 1;
  for (let i = 0; i < n; i++) out[i]! *= g;
  return out;
}

export function muxAudio(video: string, audio: Float32Array, output: string): void {
  const wav = Buffer.alloc(44 + audio.length * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + audio.length * 2, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(audio.length * 2, 40);
  for (let i = 0; i < audio.length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, audio[i]!)) * 32767), 44 + i * 2);
  const tmp = `${output}.wav`; writeFileSync(tmp, wav);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", video, "-i", tmp, "-map", "0:v", "-map", "1:a", "-c:v", "copy",
    "-af", "loudnorm=I=-16:TP=-1.5:LRA=9,aformat=channel_layouts=stereo", "-c:a", "aac", "-b:a", "192k", "-shortest", output]);
}
