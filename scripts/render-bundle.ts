/** Runs inside GitHub Actions: build the composition, render with HyperFrames,
 *  upload the MP4 to Supabase Storage and attach it to the bundle. */
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { getStorage } from "../src/lib/storage";
import { buildFilm, makePlan, pickStyle } from "../src/video/composition";
import { geminiTts, mixdown, muxAudio, recordVoice, SR, type Tts } from "../src/video/audio";
import type { Style } from "../src/video/plan";

const run = (cmd: string, args: string[], cwd: string) => execFileSync(cmd, args, { cwd, stdio: "inherit" });

export interface RenderOptions { vertical?: boolean; style?: Style; tts?: Tts | null }

export async function renderBundleToFile(bundle: Parameters<typeof makePlan>[0], dir: string, { vertical = false, style, tts }: RenderOptions = {}): Promise<string> {
  const chosen = style ?? pickStyle(bundle);
  // 1. voice first: its length decides how long every scene lasts
  const voice = await recordVoice(bundle, chosen, tts === undefined ? geminiTts() : tts);
  const lengths = Object.fromEntries(Object.entries(voice).map(([k, x]) => [k, x.length / SR]));
  const plan = makePlan(bundle, chosen, lengths, Object.keys(voice).length > 0);
  await mkdir(dir, { recursive: true });
  run("npx", ["hyperframes", "init", dir, "--non-interactive"], process.cwd()); // project scaffold
  await mkdir(join(dir, "fonts"), { recursive: true });
  await cp("node_modules/gsap/dist/gsap.min.js", join(dir, "gsap.min.js"));
  await cp("node_modules/gsap/dist/CustomEase.min.js", join(dir, "CustomEase.min.js"));
  for (const w of [500, 800]) await cp(`node_modules/@fontsource/inter/files/inter-latin-${w}-normal.woff2`, join(dir, `fonts/inter-${w}.woff2`));
  await writeFile(join(dir, "index.html"), buildFilm(bundle, plan, vertical));
  run("npx", ["hyperframes", "check"], dir);
  const out = join(dir, "out.mp4");
  run("npx", ["hyperframes", "render", "--output", out, "--quiet"], dir);
  // 3. music + sound effects + voice, mixed to the plan and muxed onto the silent render
  const final = join(dir, "final.mp4");
  muxAudio(out, mixdown(plan, voice), final);
  return final;
}

async function main() {
  const id = process.argv[2];
  if (!id) throw new Error("usage: render-bundle <bundle id>");
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const storage = getStorage();
  const bundle = await storage.getBundle(id);
  if (!bundle) throw new Error(`Bundle ${id} not found`);
  const file = await renderBundleToFile(bundle, join(process.env.RUNNER_TEMP ?? "/tmp", `video-${id}`),
    { vertical: process.env.VIDEO_FORMAT === "vertical" });
  const files = createClient(url, key, { auth: { persistSession: false } }).storage.from("videos");
  const name = `${id}-${Date.now()}.mp4`;
  const { error } = await files.upload(name, await readFile(file), { contentType: "video/mp4" });
  if (error) throw new Error(`Video upload: ${error.message}`);
  if (!(await storage.lockBundle(id))) throw new Error("Bundle is publishing; run the render again afterwards");
  try {
    const latest = (await storage.getBundle(id)) ?? bundle;
    await storage.saveBundle({ ...latest, videoUrl: files.getPublicUrl(name).data.publicUrl });
  } finally { await storage.unlockBundle(id); }
  console.log("video attached:", files.getPublicUrl(name).data.publicUrl);
}
if (process.argv[1]?.endsWith("render-bundle.ts")) main().catch((e) => { console.error(e); process.exit(1); });
