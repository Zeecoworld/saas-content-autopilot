import type { Config } from "@netlify/functions";
import { startBackground } from "../../src/lib/background";

export const config: Config = { schedule: "0 9 * * 1-5" };

export default async function handler(): Promise<Response> {
  await startBackground("draft-worker-background");
  return Response.json({ ok: true });
}
