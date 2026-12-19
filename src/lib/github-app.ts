import { createSign } from "node:crypto";

const b64 = (x: string | Buffer) => Buffer.from(x).toString("base64url");
const API = "https://api.github.com";
const gh = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });

/** The PEM may arrive with literal "\n" (single-line env var) or base64-encoded. */
function privateKey(): string {
  const raw = process.env.GITHUB_APP_PRIVATE_KEY ?? "";
  const pem = raw.includes("BEGIN") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return pem.replace(/\\n/g, "\n");
}

/** Short-lived JWT that proves we are the app (GitHub allows at most 10 minutes). */
export function appJwt(appId: string, pem: string, now = Math.floor(Date.now() / 1000)): string {
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(pem, "base64url")}`;
}

let cached: { token: string; expires: number } | undefined;

/** Installation token for GITHUB_REPO, minted on demand, so there is no credential to renew.
 *  Falls back to a personal GITHUB_TOKEN when no app is configured. */
export async function githubToken(repo: string): Promise<string> {
  const appId = process.env.GITHUB_APP_ID;
  if (!appId || !process.env.GITHUB_APP_PRIVATE_KEY) {
    if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
    throw new Error("Set GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY (or GITHUB_TOKEN) to render videos");
  }
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const jwt = appJwt(appId, privateKey());
  const inst = await fetch(`${API}/repos/${repo}/installation`, { headers: gh(jwt) });
  if (!inst.ok) throw new Error(`GitHub App is not installed on ${repo} (HTTP ${inst.status})`);
  const { id } = (await inst.json()) as { id: number };
  const res = await fetch(`${API}/app/installations/${id}/access_tokens`, { method: "POST", headers: gh(jwt) });
  if (!res.ok) throw new Error(`Could not get a GitHub installation token (HTTP ${res.status})`);
  const { token, expires_at } = (await res.json()) as { token: string; expires_at: string };
  cached = { token, expires: Date.parse(expires_at) };
  return token;
}

export async function dispatchRender(repo: string, payload: { id: string; format: string }): Promise<void> {
  const res = await fetch(`${API}/repos/${repo}/dispatches`, {
    method: "POST", headers: gh(await githubToken(repo)),
    body: JSON.stringify({ event_type: "render-video", client_payload: payload }),
  });
  if (res.status !== 204) throw new Error(`GitHub refused the render request (HTTP ${res.status})`);
}
