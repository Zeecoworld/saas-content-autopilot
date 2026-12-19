// Regression tests for publishing and metrics, with fetch mocked (no network).
process.env.GEMINI_API_KEY = "";
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
Object.assign(process.env, { TZ: "Europe/Amsterdam", SITE_URL: "https://site.test",
  X_API_KEY: "a", X_API_SECRET: "b", X_ACCESS_TOKEN: "c", X_ACCESS_SECRET: "d",
  META_PAGE_ID: "1", META_PAGE_ACCESS_TOKEN: "t", IG_USER_ID: "2",
  LINKEDIN_ACCESS_TOKEN: "t", LINKEDIN_AUTHOR_URN: "urn:li:person:1" });
import assert from "node:assert";
import { assertAdmin } from "../src/lib/api-auth";
import { fetchMetrics } from "../src/lib/analytics";
import { toLocalInput } from "../src/lib/datetime";
import { instagramPublisher } from "../src/lib/publishers/instagram";
import { escapeCommentary, linkedinPublisher } from "../src/lib/publishers/linkedin";
import { xPublisher } from "../src/lib/publishers/x";
import { generateDraft, publishBundleById } from "../src/lib/services";
import { getStorage } from "../src/lib/storage";

const calls: string[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let igFails = true;
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input); calls.push(`${init?.method ?? "GET"} ${url}`);
  if (url.startsWith("https://site.test")) return new Response("png");
  if (url.includes("/2/media/upload")) return json({ data: { id: "m1" } });
  if (url.includes("/2/tweets/")) return json({ data: { public_metrics: { retweet_count: 3, quote_count: 1 } } });
  if (url.includes("/2/tweets")) return json({ data: { id: "tw1" } });
  if (url.includes("likes.summary")) return json({ likes: { summary: { total_count: 7 } }, comments: { summary: { total_count: 2 } } });
  if (url.includes("fields=permalink")) return json({ permalink: "https://www.instagram.com/p/abc/" });
  if (url.includes("status_code")) return json({ status_code: "FINISHED" });
  if (url.endsWith("/2/media") && igFails) return json({ error: "boom" }, 500);
  return json({ id: "ig1" });
}) as typeof fetch;

async function main() {
  const draft = await generateDraft();
  await getStorage().saveBundle({ ...draft, enabledPlatforms: ["x", "instagram"] });
  const first = await publishBundleById(draft.id);
  assert.equal(first.status, "partial_failed");
  igFails = false; calls.length = 0;
  const second = await publishBundleById(draft.id);
  assert.equal(second.status, "published");
  assert.ok(!calls.some((c) => c.includes("/2/tweets")), "retry must not tweet again");
  assert.equal(second.publishResults.length, 2);

  calls.length = 0;
  await xPublisher.publish({ platform: "x", text: "hello", imageUrl: "https://site.test/a.png" });
  for (const step of ["initialize", "m1/append", "m1/finalize"]) {
    assert.ok(calls.some((c) => c.endsWith(`/2/media/upload/${step}`)), step);
  }
  const ig = await instagramPublisher.publish({ platform: "instagram", text: "hi", imageUrl: "https://site.test/a.png" });
  assert.equal(ig.url, "https://www.instagram.com/p/abc/");
  assert.equal((await fetchMetrics("facebook", "1"))?.likes, 7);
  assert.equal((await fetchMetrics("x", "1"))?.shares, 4);
  assert.equal(escapeCommentary("a (b) #saas"), "a \\(b\\) #saas");
  assert.equal(toLocalInput("2026-12-17T09:00:00.000Z"), "2026-12-17T10:00");
  // Two runs at once: only one may publish.
  await getStorage().saveBundle({ ...draft, enabledPlatforms: ["x"], publishResults: [] });
  calls.length = 0;
  const both = await Promise.allSettled([publishBundleById(draft.id), publishBundleById(draft.id)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);

  // A thread that breaks after the first tweet still counts as posted.
  const real = globalThis.fetch; let tweets = 0;
  globalThis.fetch = (async (u: string, i?: RequestInit) =>
    String(u).endsWith("/2/tweets") && ++tweets > 1 ? json({}, 500) : real(u, i)) as typeof fetch;
  const thread = await xPublisher.publish({ platform: "x", text: "one\n---\ntwo" });
  assert.ok(thread.warning);
  globalThis.fetch = real;

  // Native video on X and LinkedIn: no link in the post text.
  const video = { text: "hi", videoUrl: "https://site.test/v.mp4" };
  calls.length = 0;
  await xPublisher.publish({ platform: "x", ...video });
  assert.ok(calls.some((c) => c.endsWith("m1/append")));
  globalThis.fetch = (async (u: string, i?: RequestInit) => {
    const url = String(u);
    if (url.includes("initializeUpload")) return json({ value: { video: "urn:li:video:1", uploadToken: "",
      uploadInstructions: [{ uploadUrl: "https://up.test/1", firstByte: 0, lastByte: 2 }] } });
    if (url.startsWith("https://up.test")) return new Response("", { headers: { etag: "e1" } });
    if (url.includes("/videos/")) return json({ status: "AVAILABLE" });
    if (url.endsWith("/posts")) {
      assert.ok(String(i?.body).includes("urn:li:video:1") && !String(i?.body).includes("v.mp4"));
      return new Response("", { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
    }
    return real(u, i);
  }) as typeof fetch;
  assert.equal((await linkedinPublisher.publish({ platform: "linkedin", ...video })).postId, "urn:li:share:9");

  // Video plan: scenes in order, every cue inside the film, voice lengths stretch scenes.
  const { makePlan } = await import("../src/video/plan");
  for (const style of ["explainer", "demo"] as const) {
    const quick = makePlan(draft, style, {}, true), slow = makePlan(draft, style, { hook: 9, cta: 9, b0: 8, b1: 8, b2: 8, pain: 8, meet: 3 }, true);
    assert.ok(slow.duration > quick.duration, `${style}: voice should lengthen the film`);
    for (const pl of [quick, slow]) {
      assert.ok(pl.sfx.every((c) => c.at > -0.5 && c.at < pl.duration) && pl.vo.every((c) => c.at < pl.duration));
      const starts = Object.values(pl.s).map(([a]) => a); assert.deepEqual(starts, [...starts].sort((a, b) => a - b));
    }
  }

  // GitHub App: signed JWT, installation token, dispatch.
  const { generateKeyPairSync, createVerify } = await import("node:crypto");
  const { appJwt, dispatchRender } = await import("../src/lib/github-app");
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const jwt = appJwt("123", keys.privateKey, 1_000_000), [h, pl, sig] = jwt.split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${h}.${pl}`).verify(keys.publicKey, sig!, "base64url"));
  assert.deepEqual(JSON.parse(Buffer.from(pl!, "base64url").toString()), { iat: 999_940, exp: 1_000_540, iss: "123" });
  Object.assign(process.env, { GITHUB_APP_ID: "123", GITHUB_APP_PRIVATE_KEY: Buffer.from(keys.privateKey).toString("base64") });
  const seen: string[] = [], realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string, i?: RequestInit) => {
    const url = String(u); seen.push(`${i?.method ?? "GET"} ${url} ${(i?.headers as Record<string, string>)?.Authorization?.slice(0, 12)}`);
    if (url.endsWith("/installation")) return json({ id: 9 });
    if (url.includes("/access_tokens")) return json({ token: "ghs_x", expires_at: new Date(Date.now() + 3600_000).toISOString() });
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  await dispatchRender("o/r", { id: "i", format: "landscape" });
  await dispatchRender("o/r", { id: "i", format: "landscape" }); // token is cached
  globalThis.fetch = realFetch;
  assert.equal(seen.filter((s) => s.includes("access_tokens")).length, 1);
  assert.ok(seen.at(-1)!.endsWith("Bearer ghs_x") && seen.at(-1)!.includes("/o/r/dispatches"));

  // Dashboard source: a trailing comment must never swallow code on the same line.
  const { readFileSync: rd } = await import("node:fs");
  const page = rd(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(!/\/\/[^\n]*\b(setBundles|setStorageKind|setProfile)\(/.test(page), "code hidden inside a // comment");
  assert.ok(/^\s*setBundles\(/m.test(page) && /^\s*setStorageKind\(/m.test(page));

  // API access control.
  const get = (secret?: string) => assertAdmin(new Request("https://a.test", { headers: secret ? { "x-admin-secret": secret } : {} }));
  Object.assign(process.env, { NODE_ENV: "production" });
  assert.equal(get()?.status, 503);
  process.env.ADMIN_SECRET = "s";
  assert.equal(get()?.status, 401);
  assert.equal(get("s"), undefined);
  assert.equal(get(" s\n"), undefined, "whitespace around the secret is ignored");
  assert.equal(get("x")?.status, 401);
  console.log("regression OK");
}
main().catch((e) => { console.error(e); process.exit(1); });
