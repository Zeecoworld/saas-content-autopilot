import { END, START, StateGraph } from "@langchain/langgraph";
import { criticNode, ideaGenNode, mediaSpecNode, routeAfterCritic, writerNode } from "./nodes";
import { AgentState, type AgentInput, type AgentStateType } from "./state";

export function buildGraph() {
  return new StateGraph(AgentState)
    .addNode("ideaGen", ideaGenNode)
    .addNode("writer", writerNode)
    .addNode("critic", criticNode)
    .addNode("media", mediaSpecNode)
    .addEdge(START, "ideaGen")
    .addEdge("ideaGen", "writer")
    .addEdge("writer", "critic")
    .addConditionalEdges("critic", routeAfterCritic, { writer: "writer", media: "media" })
    .addEdge("media", END)
    .compile();
}

let compiled: ReturnType<typeof buildGraph> | undefined;
export async function runAgent(input: AgentInput): Promise<AgentStateType> {
  compiled ??= buildGraph();
  return compiled.invoke({
    saasProfile: input.saasProfile,
    pastTopics: input.pastTopics,
    winningPatterns: input.winningPatterns ?? [],
  }) as Promise<AgentStateType>;
}
