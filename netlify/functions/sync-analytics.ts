import type { Config } from "@netlify/functions";
import { startBackground } from "../../src/lib/background";

export const config: Config = { schedule: "0 6 * * 1" };

export default async function handler(): Promise<Response> {
  await startBackground("analytics-worker-background");
  return Response.json({ ok: true });
}
