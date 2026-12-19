import { z } from "zod";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ContentBundleSchema, PostMetricsSchema, WinningPatternSchema,
  type ContentBundle, type PostMetrics, type WinningPattern } from "./content-bundle";
import { DEFAULT_PROFILE, SaaSProfileSchema, type SaaSProfile } from "./saas-profile";

/** Longer than the 15-minute background function limit. */
const LOCK_TTL_MS = 16 * 60_000;

export interface StorageAdapter {
  readonly kind: "supabase" | "memory";
  getProfile(): Promise<SaaSProfile>;
  /** Exclusive per-bundle publish lock. false = someone else holds it. */
  lockBundle(id: string): Promise<boolean>;
  unlockBundle(id: string): Promise<void>;
  saveProfile(profile: SaaSProfile): Promise<SaaSProfile>;
  listBundles(limit?: number): Promise<ContentBundle[]>;
  getBundle(id: string): Promise<ContentBundle | undefined>;
  saveBundle(bundle: ContentBundle): Promise<ContentBundle>;
  listDueApproved(now: Date): Promise<ContentBundle[]>;
  listPastTopics(limit?: number): Promise<string[]>;
  /** Closed-loop feedback: raw per-post metrics + ranked top performers. */
  savePostMetrics(metrics: PostMetrics[]): Promise<void>;
  listWinningPatterns(limit?: number): Promise<WinningPattern[]>;
  saveWinningPatterns(patterns: WinningPattern[]): Promise<void>;
}

/** In-memory fallback so the app runs locally with zero setup.
 *  Data resets on restart / cold start — use Supabase in production. */
class MemoryAdapter implements StorageAdapter {
  readonly kind = "memory" as const;
  private profile: SaaSProfile = DEFAULT_PROFILE;
  private bundles = new Map<string, ContentBundle>();
  private metrics: PostMetrics[] = [];
  private winningPatterns: WinningPattern[] = [];
  async getProfile() { return this.profile; }
  private locks = new Map<string, number>();
  async lockBundle(id: string) {
    if ((this.locks.get(id) ?? 0) > Date.now()) return false;
    this.locks.set(id, Date.now() + LOCK_TTL_MS); return true;
  }
  async unlockBundle(id: string) { this.locks.delete(id); }
  async saveProfile(p: SaaSProfile) { this.profile = SaaSProfileSchema.parse(p); return this.profile; }
  async listBundles(limit = 50) {
    return [...this.bundles.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  async getBundle(id: string) { return this.bundles.get(id); }
  async saveBundle(b: ContentBundle) {
    const parsed = ContentBundleSchema.parse({ ...b, updatedAt: new Date().toISOString() });
    this.bundles.set(parsed.id, parsed); return parsed;
  }
  async listDueApproved(now: Date) {
    return [...this.bundles.values()].filter(
      (b) => b.status === "approved" && b.scheduledFor && new Date(b.scheduledFor) <= now);
  }
  async listPastTopics(limit = 30) {
    return (await this.listBundles(limit)).map((b) => `${b.selectedIdea.pillar}: ${b.selectedIdea.title}`);
  }
  async savePostMetrics(metrics: PostMetrics[]) {
    for (const m of metrics) {
      const parsed = PostMetricsSchema.parse(m);
      const i = this.metrics.findIndex((x) => x.platform === parsed.platform && x.postId === parsed.postId);
      if (i >= 0) this.metrics[i] = parsed; else this.metrics.push(parsed);
    }
  }
  async listWinningPatterns(limit = 5) { return this.winningPatterns.slice(0, limit); }
  async saveWinningPatterns(patterns: WinningPattern[]) {
    this.winningPatterns = patterns.map((p) => WinningPatternSchema.parse(p));
  }
}

class SupabaseAdapter implements StorageAdapter {
  readonly kind = "supabase" as const;
  constructor(private db: SupabaseClient) {}
  async lockBundle(id: string): Promise<boolean> {
    const stale = new Date(Date.now() - LOCK_TTL_MS).toISOString();
    const cleared = await this.db.from("publish_locks").delete().eq("bundle_id", id).lt("locked_at", stale);
    if (cleared.error) throw new Error(`Supabase lockBundle: ${cleared.error.message}`);
    // The primary key makes this insert atomic across function instances.
    const { error } = await this.db.from("publish_locks").insert({ bundle_id: id, locked_at: new Date().toISOString() });
    if (!error) return true;
    if (error.code === "23505") return false;
    throw new Error(`Supabase lockBundle: ${error.message}`);
  }
  async unlockBundle(id: string): Promise<void> {
    const { error } = await this.db.from("publish_locks").delete().eq("bundle_id", id);
    if (error) throw new Error(`Supabase unlockBundle: ${error.message}`);
  }
  async getProfile(): Promise<SaaSProfile> {
    const { data, error } = await this.db.from("saas_profile").select("data").eq("id", "default").maybeSingle();
    if (error) throw new Error(`Supabase getProfile: ${error.message}`);
    if (!data) return DEFAULT_PROFILE;
    const parsed = SaaSProfileSchema.safeParse((data as { data: unknown }).data);
    return parsed.success ? parsed.data : DEFAULT_PROFILE;
  }
  async saveProfile(profile: SaaSProfile): Promise<SaaSProfile> {
    const parsed = SaaSProfileSchema.parse(profile);
    const { error } = await this.db.from("saas_profile")
      .upsert({ id: "default", data: parsed, updated_at: new Date().toISOString() });
    if (error) throw new Error(`Supabase saveProfile: ${error.message}`);
    return parsed;
  }
  async listBundles(limit = 50): Promise<ContentBundle[]> {
    const { data, error } = await this.db.from("content_bundles")
      .select("data").order("created_at", { ascending: false }).limit(limit);
    if (error) throw new Error(`Supabase listBundles: ${error.message}`);
    return (data ?? []).map((r) => ContentBundleSchema.parse((r as { data: unknown }).data));
  }
  async getBundle(id: string): Promise<ContentBundle | undefined> {
    const { data, error } = await this.db.from("content_bundles").select("data").eq("id", id).maybeSingle();
    if (error) throw new Error(`Supabase getBundle: ${error.message}`);
    return data ? ContentBundleSchema.parse((data as { data: unknown }).data) : undefined;
  }
  async saveBundle(bundle: ContentBundle): Promise<ContentBundle> {
    const parsed = ContentBundleSchema.parse({ ...bundle, updatedAt: new Date().toISOString() });
    const { error } = await this.db.from("content_bundles").upsert({
      id: parsed.id, status: parsed.status, scheduled_for: parsed.scheduledFor ?? null,
      data: parsed, created_at: parsed.createdAt, updated_at: parsed.updatedAt,
    });
    if (error) throw new Error(`Supabase saveBundle: ${error.message}`);
    return parsed;
  }
  async listDueApproved(now: Date): Promise<ContentBundle[]> {
    const { data, error } = await this.db.from("content_bundles").select("data")
      .eq("status", "approved").lte("scheduled_for", now.toISOString());
    if (error) throw new Error(`Supabase listDueApproved: ${error.message}`);
    return (data ?? []).map((r) => ContentBundleSchema.parse((r as { data: unknown }).data));
  }
  async listPastTopics(limit = 30): Promise<string[]> {
    return (await this.listBundles(limit)).map((b) => `${b.selectedIdea.pillar}: ${b.selectedIdea.title}`);
  }
  async savePostMetrics(metrics: PostMetrics[]): Promise<void> {
    for (const m of metrics) {
      const parsed = PostMetricsSchema.parse(m);
      const { error } = await this.db.from("post_metrics").upsert({
        platform: parsed.platform, post_id: parsed.postId, bundle_id: parsed.bundleId ?? null,
        likes: parsed.likes, comments: parsed.comments, shares: parsed.shares,
        saves: parsed.saves, views: parsed.views, engagement_score: parsed.engagementScore,
        fetched_at: parsed.fetchedAt, unavailable: parsed.unavailable,
      }, { onConflict: "platform,post_id" });
      if (error) throw new Error(`Supabase savePostMetrics: ${error.message}`);
    }
  }
  async listWinningPatterns(limit = 5): Promise<WinningPattern[]> {
    const { data, error } = await this.db.from("winning_patterns").select("data").eq("id", "top5").maybeSingle();
    if (error) throw new Error(`Supabase listWinningPatterns: ${error.message}`);
    if (!data) return [];
    const parsed = z.array(WinningPatternSchema).safeParse((data as { data: unknown }).data);
    return parsed.success ? parsed.data.slice(0, limit) : [];
  }
  async saveWinningPatterns(patterns: WinningPattern[]): Promise<void> {
    const parsed = patterns.map((p) => WinningPatternSchema.parse(p));
    const { error } = await this.db.from("winning_patterns").upsert({
      id: "top5", data: parsed, updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(`Supabase saveWinningPatterns: ${error.message}`);
  }
}

const globalKey = "__saasContentStorage";
export function getStorage(): StorageAdapter {
  const g = globalThis as unknown as Record<string, StorageAdapter | undefined>;
  if (g[globalKey]) return g[globalKey];
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const adapter: StorageAdapter = url && key
    ? new SupabaseAdapter(createClient(url, key, { auth: { persistSession: false } }))
    : new MemoryAdapter();
  g[globalKey] = adapter;
  return adapter;
}
