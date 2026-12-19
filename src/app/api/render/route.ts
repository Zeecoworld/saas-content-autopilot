import { z } from "zod";
import { assertAdmin, errorResponse } from "@/lib/api-auth";
import { dispatchRender } from "@/lib/github-app";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Starts the "Render video" GitHub Actions workflow for one bundle. */
export async function POST(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await req.json());
    const repo = process.env.GITHUB_REPO;
    if (!repo) throw new Error("Set GITHUB_REPO (owner/name) to render videos");
    await dispatchRender(repo, { id, format: process.env.VIDEO_FORMAT ?? "landscape" });
    return Response.json({ queued: true }, { status: 202 });
  } catch (e) { return errorResponse(e); }
}
