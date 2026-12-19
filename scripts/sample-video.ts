process.env.GEMINI_API_KEY = "";
import { SR, type Tts } from "../src/video/audio";
import { generateDraft } from "../src/lib/services";
import type { Style } from "../src/video/plan";
import { renderBundleToFile } from "./render-bundle";

// Stand-in "voice" (syllable-like tones) so pacing and mixing can be checked without an API key.
const fakeVoice: Tts = async (text) => {
  const n = Math.floor(SR * (text.split(/\s+/).length * 0.38)), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR, syl = Math.max(0, Math.sin(2 * Math.PI * 4.2 * t)) ** 0.5;
    x[i] = (Math.sin(2 * Math.PI * 140 * t) + 0.5 * Math.sin(2 * Math.PI * 280 * t) + 0.3 * Math.sin(2 * Math.PI * 420 * t)) * 0.25 * syl; }
  return x;
};
const [dir, style, orient, voice] = process.argv.slice(2);
generateDraft().then((b) => renderBundleToFile(b, dir!, { style: style as Style, vertical: orient === "vertical", tts: voice === "voice" ? fakeVoice : null }))
  .then(console.log);
