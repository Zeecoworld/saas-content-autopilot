import type { Config } from "@netlify/functions";
import { startBackground } from "../../src/lib/background";

export const config: Config = { schedule: "*/15 * * * *" };

export default async function handler(): Promise<Response> {
  await startBackground("publish-worker-background");
  return Response.json({ ok: true });
}
