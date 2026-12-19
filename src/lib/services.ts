import { randomUUID } from "node:crypto";
import { runAgent } from "@/agent/graph";
import { ContentBundleSchema, PLATFORMS, type ContentBundle } from "./content-bundle";
import { publishBundle, statusFromResults } from "./publishers";
import { getStorage } from "./storage";

async function postWebhook(url: string, body: unknown): Promise<void> {
  try {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body) });
  } catch { /* notifications must never break drafting/publishing */ }
}

export async function generateDraft(): Promise<ContentBundle> {
  const storage = getStorage();
  const profile = await storage.getProfile();
  const pastTopics = await storage.listPastTopics(30);
  // Closed-loop feedback: winning patterns from the weekly analytics sync.
  const winningPatterns = await storage.listWinningPatterns(5).catch(() => []);
  const state = await runAgent({ saasProfile: profile, pastTopics, winningPatterns });
  if (!state.selectedIdea || !state.drafts || !state.imageSpec || !state.videoScript) {
    throw new Error("Agent finished without a complete draft bundle");
  }
  const now = new Date().toISOString();
  const bundle = ContentBundleSchema.parse({
    id: randomUUID(), status: "pending_approval", profileSnapshot: profile,
    ideas: state.generatedIdeas, selectedIdea: state.selectedIdea, drafts: state.drafts,
    imageSpec: state.imageSpec, videoScript: state.videoScript,
    enabledPlatforms: PLATFORMS, publishResults: [], retryCount: 0,
    critiqueScore: state.critiqueScore, critiqueFeedback: state.critiqueFeedback,
    source: state.source, createdAt: now, updatedAt: now,
  });
  const saved = await storage.saveBundle(bundle);

  if (process.env.VIDEO_RENDER_WEBHOOK_URL) {
    await postWebhook(process.env.VIDEO_RENDER_WEBHOOK_URL, {
      event: "video_render_requested", bundleId: saved.id,
      videoScript: saved.videoScript, imageSpec: saved.imageSpec,
      profile: saved.profileSnapshot,
      callbackHint: "POST the finished public HTTPS .mp4 URL as videoUrl on this bundle in the dashboard, or update it via the bundles API.",
    });
  }
  if (process.env.APPROVAL_WEBHOOK_URL) {
    const site = process.env.SITE_URL ?? "";
    // Slack and Discord both accept a JSON body with a text/content field.
    const text = `New draft ready for approval: "${saved.selectedIdea.title}" (${saved.selectedIdea.pillar}, critique ${Math.round(saved.critiqueScore)}/100). Review: ${site}/`;
    await postWebhook(process.env.APPROVAL_WEBHOOK_URL,
      { text, content: text, bundleId: saved.id, title: saved.selectedIdea.title });
  }
  return saved;
}

export async function publishBundleById(id: string, onlyApproved = false): Promise<ContentBundle> {
  const storage = getStorage();
  if (!(await storage.lockBundle(id))) throw new Error(`Bundle ${id} is already being published`);
  try {
    // Read after locking, so another run's results are visible.
    const bundle = await storage.getBundle(id);
    if (!bundle) throw new Error(`Bundle ${id} not found`);
    if (onlyApproved && bundle.status !== "approved") return bundle;
    // Never post twice to a platform that already succeeded.
    const done = bundle.publishResults.filter((r) => r.status === "published");
    const remaining = bundle.enabledPlatforms.filter((p) => !done.some((r) => r.platform === p));
    // Save each success at once: a run that is killed must not repost it.
    const progress = new Map(done.map((r) => [r.platform, r]));
    let saving: Promise<unknown> = Promise.resolve();
    const fresh = await publishBundle({ ...bundle, enabledPlatforms: remaining }, (result) => {
      progress.set(result.platform, { ...result });
      const publishResults = [...progress.values()];
      saving = saving.then(() => storage.saveBundle({ ...bundle, publishResults }))
        .catch((e) => console.error("could not save publish progress", e));
      return saving;
    });
    const results = [...done, ...fresh];
    const status = statusFromResults(results.filter((r) => bundle.enabledPlatforms.includes(r.platform)));
    return await storage.saveBundle({
      ...bundle, status, publishResults: results,
      retryCount: status === "published" ? bundle.retryCount : bundle.retryCount + 1,
    });
  } finally {
    await storage.unlockBundle(id);
  }
}

export async function publishDue(now = new Date()): Promise<ContentBundle[]> {
  const storage = getStorage();
  const due = await storage.listDueApproved(now);
  const out: ContentBundle[] = [];
  for (const bundle of due) {
    try { out.push(await publishBundleById(bundle.id, true)); }
    catch (e) {
      if (e instanceof Error && e.message.includes("being published")) continue;
      const latest = (await storage.getBundle(bundle.id)) ?? bundle;
      const done = latest.publishResults.filter((r) => r.status === "published");
      const error = e instanceof Error ? e.message : String(e);
      const failed = bundle.enabledPlatforms
        .filter((p) => !done.some((r) => r.platform === p))
        .map((platform) => ({ platform, status: "failed" as const, error, attemptedAt: new Date().toISOString() }));
      out.push(await storage.saveBundle({ ...latest, status: done.length ? "partial_failed" : "failed",
        retryCount: bundle.retryCount + 1, publishResults: [...done, ...failed] }));
    }
  }
  return out;
}
