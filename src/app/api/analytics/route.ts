import { assertAdmin } from "@/lib/api-auth";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  const storage = getStorage();
  return Response.json({ winningPatterns: await storage.listWinningPatterns(5), storage: storage.kind });
}
