import { assertAdmin, errorResponse } from "@/lib/api-auth";
import { SaaSProfileSchema } from "@/lib/saas-profile";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  return Response.json({ profile: await getStorage().getProfile(), storage: getStorage().kind });
}
export async function PUT(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  try {
    const profile = SaaSProfileSchema.parse(await req.json());
    return Response.json({ profile: await getStorage().saveProfile(profile) });
  } catch (e) { return errorResponse(e); }
}
