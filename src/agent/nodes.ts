/**
 * AI provider: Google Gemini — the SOLE LLM in this project.
 *
 * Every LLM call in this app goes through `model()` below, which constructs a
 * `ChatGoogleGenerativeAI` (Google Gemini) client from GEMINI_API_KEY /
 * GEMINI_MODEL (default gemini-2.5-flash). No other LLM provider is imported,
 * referenced or used anywhere in this codebase.
 *
 * When GEMINI_API_KEY is missing, `model()` returns undefined and the nodes
 * fall back to a deterministic dev-only mock (`source: "mock"`). That mock is
 * NOT Gemini: it is labelled "Dev mock — NOT Gemini" in the dashboard and in
 * the README, and it exists only so the app runs locally out of the box.
 * Production must set GEMINI_API_KEY.
 */
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { z } from "zod";
import {
  CarouselSlideSchema, DraftsSchema, IdeaSchema, ImageSpecSchema, VideoScriptSchema,
  deriveCarouselSlides,
  type CarouselSlide, type Drafts, type Idea, type WinningPattern,
} from "@/lib/content-bundle";
import type { SaaSProfile } from "@/lib/saas-profile";
import type { AgentStateType } from "./state";

export const CRITIQUE_THRESHOLD = 70;
export const MAX_CRITIC_RETRIES = 2;
/** The only LLM used by this app: Google Gemini. See the header comment. */
export const AI_PROVIDER = "google-gemini" as const;
export const GEMINI_MODEL_DEFAULT = "gemini-2.5-flash" as const;
const BANNED = ["synergy", "leverage", "game-changer", "revolutionize", "cutting-edge",
  "unlock", "supercharge", "in today's fast-paced", "delve", "elevate your"];

function model() {
  // Google Gemini is the sole LLM. No fallback to any other provider.
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return undefined;
  return new ChatGoogleGenerativeAI({
    apiKey, model: process.env.GEMINI_MODEL ?? GEMINI_MODEL_DEFAULT, temperature: 0.8,
  });
}
const profileText = (p: SaaSProfile) => JSON.stringify(p, null, 2);
const pick = <T,>(arr: T[], seed: number): T => arr[Math.abs(seed) % arr.length] as T;
const seedOf = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0);

/* ---------- deterministic dev-only mock (no GEMINI_API_KEY) ----------
 * This is NOT Gemini and is never labelled as Gemini. Dev-only, so the app
 * runs locally with zero setup. Set GEMINI_API_KEY for real Gemini drafts. */
function mockIdeas(p: SaaSProfile, past: string[], winning: WinningPattern[] = []): Idea[] {
  const seed = seedOf(p.name + past.join("|") + new Date().toISOString().slice(0, 10));
  const pain = pick(p.painPoints, seed), pain2 = pick(p.painPoints, seed + 1);
  const feat = pick(p.features, seed + 2);
  const ideas: Idea[] = [
    { title: `The real cost of: ${pain}`, pillar: "pain-point-story",
      angle: `A concrete story for ${p.targetAudience} about ${pain.toLowerCase()}, and the small process change that fixed it. Mention ${p.name} once, late.`,
      hook: `Nobody budgets for this, but it eats hours every week: ${pain.toLowerCase()}.`,
      engagementScore: 82, rationale: "Specific pain, story format, low sales pressure." },
    { title: `Stop doing more follow-ups. Fix the system instead.`, pillar: "contrarian-take",
      angle: `Argue that ${pain2.toLowerCase()} is a systems problem, not an effort problem, for ${p.targetAudience}.`,
      hook: `Working harder at follow-ups is not the fix. It is the symptom.`,
      engagementScore: 78, rationale: "Contrarian framing invites comments and saves." },
    { title: `A 10-minute audit for ${pain.toLowerCase()}`, pillar: "quick-how-to",
      angle: `Three checks ${p.targetAudience} can run today, ending with how ${feat.toLowerCase()} removes the manual step.`,
      hook: `You can find where this breaks in 10 minutes. Here is the audit.`,
      engagementScore: 85, rationale: "Actionable checklist, highly saveable." },
    { title: `Myth: you need a bigger team to fix this`, pillar: "myth-busting",
      angle: `Bust the idea that ${pain.toLowerCase()} needs headcount; show the workflow change instead.`,
      hook: `You do not have a headcount problem. You have a handoff problem.`,
      engagementScore: 74, rationale: "Myth format performs well organically." },
    { title: `Building ${p.name} in public: what we changed this week`, pillar: "build-in-public",
      angle: `Behind the scenes on ${feat.toLowerCase()}, including one thing that did not work.`,
      hook: `We shipped this, watched real users, and changed it within a week.`,
      engagementScore: 70, rationale: "Build-in-public builds trust with founders/operators." },
  ];
  const pastLower = past.map((t) => t.toLowerCase());
  const fresh = ideas.filter((i) => !pastLower.some((t) => t.includes(i.title.toLowerCase().slice(0, 30))));
  const base = fresh.length >= 3 ? fresh : ideas;
  // Closed-loop feedback (mock): ideas in a winning pillar get a boost, so
  // the mock mirrors Gemini doubling down on what actually engaged.
  const winningPillars = new Set(winning.map((w) => w.pillar));
  return base
    .map((i) => winningPillars.has(i.pillar)
      ? { ...i, engagementScore: Math.min(100, i.engagementScore + 20),
          rationale: `${i.rationale} Winning pattern: this pillar engaged best recently.` }
      : i)
    .sort((a, b) => b.engagementScore - a.engagementScore);
}

function mockDrafts(p: SaaSProfile, idea: Idea, feedback: string): Drafts {
  const pain = p.painPoints[0] ?? "manual follow-ups";
  const feat = p.features[0] ?? "one tracked workspace";
  const tighten = feedback ? "\n\nShort version: fix the handoff, not the effort." : "";
  return {
    // No URLs in main-post copy: the CTA link is posted as the first comment
    // (better reach, cheaper on X). Instagram/TikTok use "link in bio".
    linkedin: `${idea.hook}\n\n${idea.angle}\n\nFor ${p.targetAudience.toLowerCase()}, the pattern is usually the same: ${pain.toLowerCase()} is treated as a people problem, so the fix becomes more reminders, more check-ins, more noise.\n\nWhat actually helps:\n1. One place where the current step is visible\n2. Automatic nudges when something stalls\n3. No re-typing the same details into another tool\n\nThat is why we built ${p.name}: ${feat.toLowerCase()}.${tighten}\n\nWhat is the step that stalls most in your process?\n\nLink in the first comment.`,
    instagram: `${idea.hook}\n\n${idea.angle}\n\nSave this for the next time ${pain.toLowerCase()} eats your afternoon.\n\nBuilt with ${p.name}, link in bio.\n\n#buildinpublic #saas #operations #smallbusiness`,
    facebook: `${idea.hook}\n\n${idea.angle}\n\nIf ${pain.toLowerCase()} sounds familiar, you are not alone. It is the step most teams tell us stalls first.\n\n${p.name} helps with ${feat.toLowerCase()}.\n\nLink in the first comment.`,
    tiktok: `${idea.hook} Full breakdown in the video. ${p.name}, link in bio. #buildinpublic #saas #operations`,
    x: `${idea.hook}\n---\n${idea.angle}\n---\nThe fix is not more effort. It is one visible step, automatic nudges, and no re-typing.\n---\nWe built ${p.name} for exactly that: ${feat.toLowerCase()}.\nLink in the reply below.`,
  };
}

function scoreDrafts(d: Drafts): { score: number; feedback: string } {
  const all = Object.values(d).join("\n").toLowerCase();
  const hits = BANNED.filter((b) => all.includes(b));
  const exclamations = (all.match(/!/g) ?? []).length;
  let score = 88 - hits.length * 12 - Math.max(0, exclamations - 2) * 4;
  if (d.linkedin.length < 300) score -= 10;
  if (!d.x.includes("---") && d.x.length > 280) score -= 10;
  score = Math.max(0, Math.min(100, score));
  return { score, feedback: hits.length
    ? `Remove buzzwords: ${hits.join(", ")}. Be specific, cut hype.`
    : "Specific, plain-spoken, low sales pressure. Approved." };
}

/* ---------- LangGraph nodes ---------- */
export async function ideaGenNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const winning = state.winningPatterns ?? [];
  const winningText = winning.length
    ? `\n\nWINNING PATTERNS (from the weekly analytics sync — these hooks, pain points and pillars actually got engagement; double down on them, vary the angle, do NOT copy a winning title verbatim):\n${winning.map((w) => `- [${w.pillar} on ${w.platform}, engagement ${Math.round(w.engagementScore)}] "${w.title}" — hook: "${w.hook}"`).join("\n")}`
    : "\n\nWINNING PATTERNS: none yet — the weekly analytics sync has not ranked any published posts. Generate from the profile and past topics only.";
  const llm = model();
  if (!llm) {
    const ideas = mockIdeas(state.saasProfile, state.pastTopics, winning);
    return { generatedIdeas: ideas, selectedIdea: ideas[0], source: "mock" };
  }
  const schema = z.object({ ideas: z.array(IdeaSchema).length(5) });
  const out = await llm.withStructuredOutput(schema).invoke(
    `You are an organic social content strategist. Using ONLY this SaaS profile and the past topics to avoid, brainstorm exactly 5 distinct ideas, one per pillar: pain-point-story, contrarian-take, quick-how-to, myth-busting, build-in-public. Score each 0-100 for organic engagement. Non-salesy, specific, no buzzwords.${winningText}\n\nPROFILE:\n${profileText(state.saasProfile)}\n\nPAST TOPICS TO AVOID REPEATING:\n${state.pastTopics.join("\n") || "(none)"}`);
  const ideas = [...out.ideas].sort((a, b) => b.engagementScore - a.engagementScore);
  return { generatedIdeas: ideas, selectedIdea: ideas[0], source: "gemini" };
}

export async function writerNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const idea = state.selectedIdea;
  if (!idea) throw new Error("writerNode: no selectedIdea");
  const llm = model();
  if (!llm) return { drafts: mockDrafts(state.saasProfile, idea, state.critiqueFeedback), source: "mock" };
  const drafts = await llm.withStructuredOutput(DraftsSchema).invoke(
    `Never use em dashes or en dashes in any copy. Write native, non-salesy organic copy for LinkedIn (<=3000 chars, story + question), Instagram (<=2200, hook first line, 3-5 hashtags), Facebook Page (<=3000), TikTok caption (<=2200), and X (a thread, posts separated by a line containing only ---, each post <=280 chars). Tone: ${state.saasProfile.toneOfVoice}. Mention the product once, late. IMPORTANT: put NO URL or link in any draft — the CTA link is posted as the first comment after publishing. End LinkedIn/Facebook/X with "Link in the first comment." / "Link in the reply below." and use "link in bio" for Instagram/TikTok. Avoid these words: ${BANNED.join(", ")}.${state.critiqueFeedback ? `\nFix this critique: ${state.critiqueFeedback}` : ""}\n\nPROFILE:\n${profileText(state.saasProfile)}\n\nIDEA:\n${JSON.stringify(idea, null, 2)}`);
  return { drafts: DraftsSchema.parse(drafts), source: "gemini" };
}

export async function criticNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  if (!state.drafts) throw new Error("criticNode: no drafts");
  const heuristic = scoreDrafts(state.drafts);
  const llm = model();
  if (!llm) {
    return { critiqueScore: heuristic.score, critiqueFeedback: heuristic.feedback,
      retryCount: heuristic.score < CRITIQUE_THRESHOLD ? state.retryCount + 1 : state.retryCount };
  }
  const schema = z.object({ score: z.number().min(0).max(100), feedback: z.string().max(600) });
  const out = await llm.withStructuredOutput(schema).invoke(
    `Critique these social drafts for generic AI fluff, buzzwords (${BANNED.join(", ")}), and overly promotional tone. Score 0-100; below ${CRITIQUE_THRESHOLD} means rewrite. Be blunt and specific.\n\n${JSON.stringify(state.drafts, null, 2)}`);
  const score = Math.min(out.score, heuristic.score + 10);
  return { critiqueScore: score, critiqueFeedback: out.feedback,
    retryCount: score < CRITIQUE_THRESHOLD ? state.retryCount + 1 : state.retryCount };
}

export function routeAfterCritic(state: AgentStateType): "writer" | "media" {
  return state.critiqueScore < CRITIQUE_THRESHOLD && state.retryCount <= MAX_CRITIC_RETRIES
    ? "writer" : "media";
}

export async function mediaSpecNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const idea = state.selectedIdea;
  if (!idea) throw new Error("mediaSpecNode: no selectedIdea");
  const p = state.saasProfile;
  const llm = model();
  if (!llm) {
    const slides: CarouselSlide[] = [
      { role: "cover", title: idea.title.slice(0, 90), body: idea.hook.slice(0, 280), stat: "" },
      { role: "problem", title: `The problem: ${(p.painPoints[0] ?? "The manual chase").slice(0, 70)}`, body: idea.angle.slice(0, 280), stat: "" },
      { role: "insight", title: "What actually works", body: "One visible step, automatic nudges, no re-typing.", stat: "" },
      { role: "solution", title: `How ${p.name} helps`, body: (p.features[0] ?? "One tracked workspace").slice(0, 280), stat: "" },
      { role: "cta", title: `Try ${p.name}`, body: p.tagline.slice(0, 280), stat: "" },
    ];
    return {
      imageSpec: { title: idea.title.slice(0, 90), stat: "", subtext: p.tagline.slice(0, 140),
        accentColor: p.brandColors.accent, slides },
      videoScript: {
        hookText: idea.hook.slice(0, 160),
        bulletPoints: [p.painPoints[0] ?? "The manual chase", "One visible current step",
          "Automatic nudges when it stalls", p.features[0] ?? "One tracked workspace"],
        ctaText: `Try ${p.name}, link in bio`, theme: idea.pillar,
        storyboard: [
          { seconds: "0-3", visual: "Close-up, frustrated operator, inbox full", onScreenText: idea.hook.slice(0, 80), voiceover: idea.hook },
          { seconds: "3-12", visual: "Screen recording style walkthrough of the fix", onScreenText: "One visible step", voiceover: idea.angle },
          { seconds: "12-20", visual: "Before/after split, calm workspace", onScreenText: p.tagline.slice(0, 80), voiceover: `${p.name}: ${p.tagline}` },
          { seconds: "20-25", visual: "Logo end card with CTA", onScreenText: `Try ${p.name}`, voiceover: `Link in bio to try ${p.name}.` },
        ],
      },
      source: "mock",
    };
  }
  const schema = z.object({ imageSpec: ImageSpecSchema, videoScript: VideoScriptSchema });
  const out = await llm.withStructuredOutput(schema).invoke(
    `Create (1) Satori image props: short title, optional stat, subtext, accentColor exactly ${p.brandColors.accent}, plus a 5-slide carousel array in role order cover, problem, insight, solution, cta — each slide: role, title (<=90 chars), body (<=280 chars), optional stat; and (2) a 20-30s short-form video script/storyboard JSON. Idea: ${JSON.stringify(idea)}. Profile: ${profileText(p)}`);
  const imageSpec = ImageSpecSchema.parse({ ...out.imageSpec, accentColor: p.brandColors.accent });
  // Gemini may omit slides; derive the 5-slide carousel rather than losing it.
  const slides = imageSpec.slides && imageSpec.slides.length > 0
    ? imageSpec.slides
    : deriveCarouselSlides({ imageSpec, selectedIdea: idea, profileSnapshot: p, videoScript: out.videoScript });
  return { imageSpec: { ...imageSpec, slides }, videoScript: out.videoScript, source: "gemini" };
}
