import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
export async function queueEvent(
  ctx: MutationCtx,
  loan: Id<"loans">,
  kind: Doc<"events">["kind"],
  audience: string,
  reminderDay?: string,
) {
  const key = kind + ":" + loan + (reminderDay ? ":" + reminderDay : "");
  const existing = await ctx.db
    .query("events")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing) return existing._id;
  const id = await ctx.db.insert("events", {
    key,
    loanId: loan,
    kind,
    audience,
    createdAt: Date.now(),
    state: "pending",
    attempts: 0,
    ...(reminderDay ? { reminderDay } : {}),
  });
  if (kind !== "loan.overdue")
    await ctx.scheduler.runAfter(0, internal.automation.dispatch, { id });
  return id;
}
