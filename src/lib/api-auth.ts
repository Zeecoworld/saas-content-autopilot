/** Data and mutation APIs require header x-admin-secret. Without ADMIN_SECRET
 *  they are open in local dev only and closed in production. */
export function assertAdmin(req: Request): Response | undefined {
  const secret = process.env.ADMIN_SECRET?.trim(); // stray spaces/newlines from pasting are a common cause of lockouts
  if (!secret) {
    return process.env.NODE_ENV === "production"
      ? Response.json({ error: "Set the ADMIN_SECRET environment variable to use this deployment" }, { status: 503 })
      : undefined;
  }
  const sent = req.headers.get("x-admin-secret")?.trim();
  if (sent === secret) return undefined;
  return Response.json({ error: sent ? "Unauthorized: that admin secret is not correct" : "Unauthorized: enter the admin secret and press Unlock" }, { status: 401 });
}
export function errorResponse(e: unknown): Response {
  const message = e instanceof Error ? e.message : String(e);
  const status = message.includes("not found") ? 404 : message.includes("being published") ? 409 : 400;
  return Response.json({ error: message }, { status });
}
