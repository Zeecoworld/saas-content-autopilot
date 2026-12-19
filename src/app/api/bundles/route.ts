import { z } from "zod";
import { assertAdmin, errorResponse } from "@/lib/api-auth";
import { DraftsSchema, PlatformSchema } from "@/lib/content-bundle";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  return Response.json({ bundles: await getStorage().listBundles(50), storage: getStorage().kind });
}

const PatchSchema = z.object({
  id: z.string().uuid(),
  drafts: DraftsSchema.optional(),
  videoUrl: z.string().url().optional().or(z.literal("")),
  enabledPlatforms: z.array(PlatformSchema).min(1).optional(),
  scheduledFor: z.string().datetime().optional().or(z.literal("")),
  status: z.enum(["pending_approval", "approved"]).optional(),
});

export async function PATCH(req: Request) {
  const denied = assertAdmin(req); if (denied) return denied;
  try {
    const patch = PatchSchema.parse(await req.json());
    const storage = getStorage();
    // Do not overwrite a bundle while it is publishing.
    if (!(await storage.lockBundle(patch.id))) throw new Error(`Bundle ${patch.id} is being published, try again shortly`);
    try {
    const bundle = await storage.getBundle(patch.id);
    if (!bundle) throw new Error(`Bundle ${patch.id} not found`);
    const next = { ...bundle };
    if (patch.drafts) next.drafts = patch.drafts;
    if (patch.enabledPlatforms) next.enabledPlatforms = patch.enabledPlatforms;
    if (patch.status) next.status = patch.status;
    if (patch.videoUrl !== undefined) {
      if (patch.videoUrl) next.videoUrl = patch.videoUrl; else delete next.videoUrl;
    }
    if (patch.scheduledFor !== undefined) {
      if (patch.scheduledFor) next.scheduledFor = patch.scheduledFor; else delete next.scheduledFor;
    }
    // The scheduler only picks up bundles with a date: approving without one means "next run".
    if (patch.status === "approved" && !next.scheduledFor) next.scheduledFor = new Date().toISOString();
    return Response.json({ bundle: await storage.saveBundle(next) });
    } finally { await storage.unlockBundle(patch.id); }
  } catch (e) { return errorResponse(e); }
}
