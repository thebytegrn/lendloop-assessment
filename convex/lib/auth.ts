import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "../_generated/server";
type Ctx = QueryCtx | MutationCtx;
export function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ConvexError(message);
}
export async function requireUser(ctx: Ctx) {
  const identity = await ctx.auth.getUserIdentity();
  assert(identity, "Sign in to continue.");
  return identity;
}
// Role comes solely from a server-only configuration, never client data or editable metadata.
export function isAdmin(subject: string) {
  return (process.env.LENDLOOP_ADMIN_SUBJECTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(subject);
}
export async function requireAdmin(ctx: Ctx) {
  const identity = await requireUser(ctx);
  assert(isAdmin(identity.subject), "Admin access required.");
  return identity;
}
export async function getMember(ctx: Ctx, subject: string) {
  return ctx.db
    .query("members")
    .withIndex("by_subject", (q) => q.eq("subject", subject))
    .unique();
}
export async function ensureMember(ctx: MutationCtx) {
  const identity = await requireUser(ctx);
  if (!(await getMember(ctx, identity.subject))) {
    await ctx.db.insert("members", {
      subject: identity.subject,
      displayName: (identity.givenName ?? identity.name ?? "Community member").slice(0, 80),
      trusted: false,
    });
  }
  return identity;
}
