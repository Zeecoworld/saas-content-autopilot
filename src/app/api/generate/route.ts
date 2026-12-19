import { assertAdmin, errorResponse } from "@/lib/api-auth";
import { generateDraft } from "@/lib/services";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  try { return Response.json({ bundle: await generateDraft() }); }
  catch (e) { return errorResponse(e); }
}
