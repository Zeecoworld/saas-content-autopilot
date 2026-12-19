import { Annotation } from "@langchain/langgraph";
import type { Drafts, Idea, ImageSpec, VideoScript, WinningPattern } from "@/lib/content-bundle";
import type { SaaSProfile } from "@/lib/saas-profile";

export interface AgentInput {
  saasProfile: SaaSProfile;
  pastTopics: string[];
  /** Top performers from the weekly analytics sync (may be empty). */
  winningPatterns?: WinningPattern[];
}

export const AgentState = Annotation.Root({
  saasProfile: Annotation<SaaSProfile>(),
  pastTopics: Annotation<string[]>({ reducer: (_a, b) => b, default: () => [] }),
  /** Winning patterns from the closed-loop feedback engine. */
  winningPatterns: Annotation<WinningPattern[]>({ reducer: (_a, b) => b, default: () => [] }),
  generatedIdeas: Annotation<Idea[]>({ reducer: (_a, b) => b, default: () => [] }),
  selectedIdea: Annotation<Idea | undefined>({ reducer: (_a, b) => b, default: () => undefined }),
  drafts: Annotation<Drafts | undefined>({ reducer: (_a, b) => b, default: () => undefined }),
  critiqueScore: Annotation<number>({ reducer: (_a, b) => b, default: () => 0 }),
  critiqueFeedback: Annotation<string>({ reducer: (_a, b) => b, default: () => "" }),
  retryCount: Annotation<number>({ reducer: (_a, b) => b, default: () => 0 }),
  imageSpec: Annotation<ImageSpec | undefined>({ reducer: (_a, b) => b, default: () => undefined }),
  videoScript: Annotation<VideoScript | undefined>({ reducer: (_a, b) => b, default: () => undefined }),
  source: Annotation<"gemini" | "mock">({ reducer: (_a, b) => b, default: () => "mock" }),
});
export type AgentStateType = typeof AgentState.State;
