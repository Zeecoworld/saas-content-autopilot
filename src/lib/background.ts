/** Netlify stops scheduled functions after 30 s, so they only start a
 *  background function (15 min). It is a public URL, hence the secret. */
export async function startBackground(name: string, body?: unknown): Promise<void> {
  const base = (process.env.URL || process.env.SITE_URL)?.replace(/\/$/, "");
  const secret = process.env.ADMIN_SECRET;
  if (!base || !secret) throw new Error("Set ADMIN_SECRET and SITE_URL to run background jobs");
  const res = await fetch(`${base}/.netlify/functions/${name}`, {
    method: "POST", headers: { "x-admin-secret": secret }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`Could not start ${name} (HTTP ${res.status})`);
}

/** Background worker wrapper. Errors are logged, not thrown, so Netlify does not
 *  automatically retry a job that may already have posted. */
export function backgroundJob(job: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<void> => {
    const secret = process.env.ADMIN_SECRET;
    if (!secret || req.headers.get("x-admin-secret") !== secret) return;
    try { await job(req); } catch (e) { console.error("background job failed", e); }
  };
}
