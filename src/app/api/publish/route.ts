import { startBackground } from "@/lib/background";
import { z } from "zod";
import { assertAdmin, errorResponse } from "@/lib/api-auth";
import { publishBundleById } from "@/lib/services";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  try {
    const { id } = z.object({ id: z.string().uuid() }).parse(await req.json());
    // Production: publishing can outlast a web request, so hand it to the worker.
    // The dashboard has already marked the bundle approved and due.
    if (process.env.NODE_ENV === "production") {
      await startBackground("publish-worker-background");
      return Response.json({ queued: true, id }, { status: 202 });
    }
    return Response.json({ bundle: await publishBundleById(id) });
  } catch (e) { return errorResponse(e); }
}
