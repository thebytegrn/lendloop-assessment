import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify } from "./lib/signature";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
async function authenticate(req: Request) {
  const body = await req.text();
  if (body.length > 4096) return null;
  return (await verify(
    process.env.LENDLOOP_CALLBACK_SECRET ?? "",
    req.headers.get("x-lendloop-timestamp") ?? "",
    body,
    req.headers.get("x-lendloop-signature") ?? "",
  ))
    ? body
    : null;
}
const http = httpRouter();
http.route({
  path: "/automation/overdue",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await authenticate(req);
    if (body === null) return json({ error: "Unauthorized" }, 401);
    try {
      if (JSON.parse(body).operation !== "overdue")
        return json({ error: "Invalid operation" }, 400);
      return json({ events: await ctx.runMutation(internal.automation.overdue, {}) });
    } catch {
      return json({ error: "Unable to retrieve overdue events" }, 400);
    }
  }),
});
http.route({
  path: "/automation/receipt",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await authenticate(req);
    if (body === null) return json({ error: "Unauthorized" }, 401);
    try {
      return json(await ctx.runMutation(internal.automation.receipt, JSON.parse(body)));
    } catch {
      return json({ error: "Invalid event" }, 400);
    }
  }),
});
export default http;
