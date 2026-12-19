"use client";
import { useCallback, useEffect, useState } from "react";
import type { ContentBundle, Platform, WinningPattern } from "@/lib/content-bundle";
import { carouselSlidesFor, PLATFORMS, slideOgParams } from "@/lib/content-bundle";
import { toLocalInput } from "@/lib/datetime";
import type { SaaSProfile } from "@/lib/saas-profile";

const lines = (items: string[]) => items.map((x) => x.trim()).filter(Boolean);

export default function Dashboard() {
  const [profile, setProfile] = useState<SaaSProfile | undefined>();
  const [bundles, setBundles] = useState<ContentBundle[]>([]);
  const [winning, setWinning] = useState<WinningPattern[]>([]);
  const [storageKind, setStorageKind] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [adminSecret, setAdminSecret] = useState("");

  const headers = useCallback((): Record<string, string> => ({
    "Content-Type": "application/json",
    ...(adminSecret ? { "x-admin-secret": adminSecret } : {}),
  }), [adminSecret]);

  const load = useCallback(async () => {
    const get = async (path: string) => {
      const r = await fetch(path, { headers: headers() });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
      return body;
    };
    const [p, b, a] = await Promise.all([
      get("/api/profile"), get("/api/bundles"),
      get("/api/analytics").catch(() => ({ winningPatterns: [] })),
    ]);
    setProfile((current) => current ?? p.profile); // keep unsaved edits
    setBundles(b.bundles ?? []);
    setStorageKind(b.storage ?? p.storage ?? "");
    setWinning(a.winningPatterns ?? []);
  }, [headers]);
  // First load only; with ADMIN_SECRET set, the Unlock button loads again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load().catch((e) => setError(String(e))); }, []);

  async function act(label: string, fn: () => Promise<Response>) {
    setBusy(label); setError("");
    try {
      const res = await fn();
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      await load();
      if (res.status === 202) setError("Job started. Video renders take a few minutes: refresh to see them.");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(""); }
  }

  const patchBundle = (bundle: ContentBundle, patch: Record<string, unknown>) =>
    act(`save-${bundle.id}`, () => fetch("/api/bundles", {
      method: "PATCH", headers: headers(), body: JSON.stringify({ id: bundle.id, ...patch }),
    }));

  if (!profile) return <main><h1>SaaS Content Autopilot</h1><p className="muted">Enter the admin secret if this deployment has one.</p>
    <input type="password" placeholder="Admin secret" value={adminSecret} onChange={(e) => setAdminSecret(e.target.value)} />
    <div className="row"><button onClick={() => { setError(""); load().catch((e) => setError(String(e))); }}>Unlock</button></div>
    {error && <p className="error">{error}</p>}</main>;

  const set = (patch: Partial<SaaSProfile>) => setProfile({ ...profile, ...patch });
  const og = (b: ContentBundle, format: string) => {
    const q = new URLSearchParams({ format, title: b.imageSpec.title, stat: b.imageSpec.stat,
      subtext: b.imageSpec.subtext, accent: b.imageSpec.accentColor,
      primary: b.profileSnapshot.brandColors.primary,
      secondary: b.profileSnapshot.brandColors.secondary, brand: b.profileSnapshot.name });
    return `/og-image?${q.toString()}`;
  };

  return (
    <main>
      <h1>SaaS Content Autopilot</h1>
      <p className="muted">One input: your SaaS profile. Ideas, drafts, images and video scripts
        are generated autonomously by <b>Google Gemini</b> (the only AI model used;
        <code> GEMINI_MODEL</code>, default <code>gemini-2.5-flash</code>. Set{" "}
        <code>GEMINI_API_KEY</code> to use it; without a key, drafts use a
        clearly labelled dev-only mock, <b>not</b> Gemini). You approve, then it publishes.
        Storage: <b>{storageKind}</b>
        {storageKind === "memory" ? " (mock fallback, set Supabase env vars for production)" : ""}.</p>
      {error && <p className="error">{error}</p>}

      <section className="card">
        <h2>What is working: top performers</h2>
        <p className="muted">Weekly analytics sync (Mondays 06:00 UTC) ranks published posts by
          weighted engagement (likes ×1, comments ×3, shares ×4, saves ×5). The top 5 are fed
          back into Gemini&apos;s idea generation as winning patterns. The next drafts double
          down on these hooks, pain points and pillars.</p>
        {winning.length === 0
          ? <p className="muted">No winning patterns yet. Publish some posts, then the weekly sync will rank them here.</p>
          : <ul>{winning.map((w) => <li key={`${w.platform}-${w.metrics.postId}`}>
              <b className="score">{Math.round(w.engagementScore)}</b> {w.title}
              <span className="muted"> ({w.pillar} · {w.platform} · {w.metrics.likes} likes, {w.metrics.comments} comments, {w.metrics.shares} shares, {w.metrics.saves} saves)</span>
            </li>)}</ul>}
      </section>

      <section className="card">
        <h2>SaaS profile settings</h2>
        <div className="grid">
          <div><label>Name</label><input value={profile.name} onChange={(e) => set({ name: e.target.value })} /></div>
          <div><label>Tagline</label><input value={profile.tagline} onChange={(e) => set({ tagline: e.target.value })} /></div>
          <div><label>CTA URL</label><input value={profile.ctaUrl} onChange={(e) => set({ ctaUrl: e.target.value })} /></div>
          <div><label>Tone of voice</label><input value={profile.toneOfVoice} onChange={(e) => set({ toneOfVoice: e.target.value })} /></div>
          <div><label>Contact email (optional, shown on the Contact page)</label><input type="email" placeholder="you@example.com" value={profile.contactEmail ?? ""} onChange={(e) => set({ contactEmail: e.target.value || undefined })} /></div>
        </div>
        <label>Description</label>
        <textarea value={profile.description} onChange={(e) => set({ description: e.target.value })} />
        <label>Target audience</label>
        <input value={profile.targetAudience} onChange={(e) => set({ targetAudience: e.target.value })} />
        <div className="grid">
          <div><label>Pain points (one per line)</label>
            <textarea value={profile.painPoints.join("\n")}
              onChange={(e) => set({ painPoints: e.target.value.split("\n") })} /></div>
          <div><label>Key features (one per line)</label>
            <textarea value={profile.features.join("\n")}
              onChange={(e) => set({ features: e.target.value.split("\n") })} /></div>
        </div>
        <div className="grid">
          {(["primary", "secondary", "accent"] as const).map((k) => (
            <div key={k}><label>Brand {k}</label>
              <input type="color" value={profile.brandColors[k]}
                onChange={(e) => set({ brandColors: { ...profile.brandColors, [k]: e.target.value } })} />
              <span className="muted">{profile.brandColors[k]}</span></div>
          ))}
          <div><label>Admin secret (if ADMIN_SECRET is set)</label>
            <input type="password" value={adminSecret} onChange={(e) => setAdminSecret(e.target.value)} /></div>
        </div>
        <div className="row">
          <button disabled={!!busy} onClick={() => act("profile", async () => {
            const cleaned = { ...profile, painPoints: lines(profile.painPoints), features: lines(profile.features) };
            const res = await fetch("/api/profile", { method: "PUT", headers: headers(), body: JSON.stringify(cleaned) });
            if (res.ok) setProfile(cleaned);
            return res;
          })}>
            Save profile</button>
          <button disabled={!!busy} onClick={() => act("generate", () =>
            fetch("/api/generate", { method: "POST", headers: headers() }))}>
            {busy === "generate" ? "Generating…" : "Generate new ideas and drafts"}</button>
        </div>
      </section>

      <h2>Draft review queue ({bundles.length})</h2>
      {bundles.length === 0 && <p className="muted">No drafts yet. Generate one above,
        or wait for the weekday 09:00 UTC scheduled function.</p>}

      {bundles.map((b) => (
        <BundleCard key={b.id} bundle={b} busy={busy} og={og}
          onPatch={(patch) => patchBundle(b, patch)}
          onRender={() => act(`render-${b.id}`, () => fetch("/api/render", { method: "POST", headers: headers(), body: JSON.stringify({ id: b.id }) }))}
          onPublish={(patch) => act(`publish-${b.id}`, async () => {
            const saved = await fetch("/api/bundles", { method: "PATCH", headers: headers(),
              body: JSON.stringify({ id: b.id, ...patch, scheduledFor: new Date().toISOString(), status: "approved" }) });
            if (!saved.ok) return saved;
            return fetch("/api/publish", { method: "POST", headers: headers(),
              body: JSON.stringify({ id: b.id }) });
          })} />
      ))}
    </main>
  );
}

function BundleCard({ bundle: b, busy, og, onPatch, onPublish, onRender }: {
  onRender: () => void;
  bundle: ContentBundle; busy: string;
  og: (b: ContentBundle, format: string) => string;
  onPatch: (patch: Record<string, unknown>) => void;
  onPublish: (patch: Record<string, unknown>) => void;
}) {
  const [drafts, setDrafts] = useState(b.drafts);
  const [videoUrl, setVideoUrl] = useState(b.videoUrl ?? "");
  const [scheduledFor, setScheduledFor] = useState(toLocalInput(b.scheduledFor));
  const [enabled, setEnabled] = useState<Platform[]>(b.enabledPlatforms);
  useEffect(() => { setDrafts(b.drafts); setVideoUrl(b.videoUrl ?? "");
    setScheduledFor(toLocalInput(b.scheduledFor)); setEnabled(b.enabledPlatforms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.id, b.updatedAt]);

  const toggle = (p: Platform) =>
    setEnabled(enabled.includes(p) ? enabled.filter((x) => x !== p) : [...enabled, p]);
  const saveAll = (status?: string) => onPatch({
    drafts, videoUrl, enabledPlatforms: enabled,
    scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : "",
    ...(status ? { status } : {}),
  });

  return (
    <section className="card">
      <div className="row">
        <span className={`badge status status-${b.status}`}>{b.status.replace(/_/g, " ")}</span>
        <span className="badge">{b.selectedIdea.pillar}</span>
        <span className="badge">critique {Math.round(b.critiqueScore)}/100</span>
        <span className={b.source === "gemini" ? "badge badge-gemini" : "badge badge-mock"}>{b.source === "gemini" ? "Google Gemini" : "Dev mock, NOT Gemini (no GEMINI_API_KEY)"}</span>
        <span className="muted">{new Date(b.createdAt).toLocaleString()}</span>
      </div>
      <h3>{b.selectedIdea.title}</h3>
      <p className="muted">{b.selectedIdea.angle}</p>
      <details><summary>All brainstormed ideas ({b.ideas.length})</summary>
        <ul>{b.ideas.map((i) => <li key={i.title}><b className="score">{i.engagementScore}</b> {i.title}
          <span className="muted"> ({i.pillar}) {i.rationale}</span></li>)}</ul></details>
      <p className="muted">Critic: {b.critiqueFeedback}</p>

      <div className="grid">
        <div>
          <label>Carousel preview: 5 slides (Cover → Problem → Insight → Solution → CTA)</label>
          <div className="grid">
            {carouselSlidesFor(b).map((slide, i) => (
              <div key={slide.role}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="preview" alt={`${slide.role}: ${slide.title}`}
                  src={`/og-image?${slideOgParams(b, "square", i).toString()}`} />
                <p className="muted">{i + 1}. {slide.role}: {slide.title}</p>
              </div>
            ))}
          </div>
          <p className="muted">Published as a native carousel on LinkedIn / Instagram / Facebook / X (up to 4 images on X);
            single image on TikTok/video posts. Main post copy stays link-free. The UTM-tagged CTA link is posted as the first comment.</p>
        </div>
        <div>
          <label>Video URL (optional public HTTPS .mp4, required for TikTok)</label>
          <input placeholder="https://…/clip.mp4" value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)} />
          <div className="row"><button disabled={!!busy} onClick={onRender}>Render video</button></div>
          {videoUrl && <video className="preview" controls src={videoUrl} />}
          <label>Video script</label>
          <ol className="beats">
            {b.videoScript.storyboard.map((s, i) => (
              <li key={i}>
                <span className="time">{s.seconds}s</span>
                <div>
                  {s.onScreenText && <p className="onscreen">{s.onScreenText}</p>}
                  {s.voiceover && <p>{s.voiceover}</p>}
                  <p className="muted">{s.visual}</p>
                </div>
              </li>
            ))}
          </ol>
          <details><summary>Raw script data</summary><pre>{JSON.stringify(b.videoScript, null, 2)}</pre></details>
        </div>
      </div>

      <div className="grid">
        {PLATFORMS.map((p) => (
          <div key={p}><label>{p} copy ({drafts[p].length} chars)</label>
            <textarea value={drafts[p]} onChange={(e) => setDrafts({ ...drafts, [p]: e.target.value })} /></div>
        ))}
      </div>

      <label>Publish to</label>
      <div>{PLATFORMS.map((p) => (
        <span className="toggle" key={p}>
          <input type="checkbox" checked={enabled.includes(p)} onChange={() => toggle(p)} />{p}
        </span>))}</div>
      <label>Schedule for (local time)</label>
      <input type="datetime-local" value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} />

      {b.publishResults.length > 0 && (
        <div><label>Publish results (retries: {b.retryCount})</label>
          <ul className="results">{b.publishResults.map((r) => <li key={r.platform}><b>{r.platform}</b>: {r.status}
            {r.url ? <> <a href={r.url} target="_blank" rel="noreferrer">{r.url}</a></> : null}
            {r.firstCommentId ? <span className="muted"> first comment {r.firstCommentId}</span> : null}
            {r.firstCommentError ? <span className="error"> first comment failed: {r.firstCommentError}</span> : null}
            {r.warning ? <span className="error"> {r.warning}</span> : null}
            {r.error ? <span className="error"> {r.error}</span> : null}</li>)}</ul></div>
      )}

      <div className="row">
        <button className="secondary" disabled={!!busy} onClick={() => saveAll()}>Save edits</button>
        <button disabled={!!busy || enabled.length === 0} onClick={() => saveAll("approved")}>
          Approve and queue for auto-publish</button>
        <button disabled={!!busy || enabled.length === 0} onClick={() => onPublish({
          drafts, videoUrl, enabledPlatforms: enabled,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : "",
        })}>Publish Now</button>
      </div>
    </section>
  );
}
