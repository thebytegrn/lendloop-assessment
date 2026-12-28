import { v } from "convex/values";
import {
  internalQuery,
  internalMutation,
  internalAction,
  query,
  mutation,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { eventKind } from "./schema";
import { requireAdmin, requireUser, assert } from "./lib/auth";
import { utcDay } from "./lib/dates";
import { queueEvent } from "./lib/outbox";
import { signedHeaders } from "./lib/signature";
type EventPayload = {
  key: string;
  loanId: Id<"loans">;
  kind: Doc<"events">["kind"];
  reminderDay?: string;
};
function payload(e: Doc<"events">): EventPayload {
  return {
    key: e.key,
    loanId: e.loanId,
    kind: e.kind,
    ...(e.reminderDay ? { reminderDay: e.reminderDay } : {}),
  };
}
export const get = internalQuery({
  args: { id: v.id("events") },
  handler: async (ctx, { id }): Promise<Doc<"events"> | null> => ctx.db.get(id),
});
export const begin = internalMutation({
  args: { id: v.id("events") },
  handler: async (ctx, { id }): Promise<EventPayload | null> => {
    const e = await ctx.db.get(id);
    if (!e || e.state !== "pending" || e.attempts >= 5 || e.kind === "loan.overdue") return null;
    await ctx.db.patch(id, { attempts: e.attempts + 1 });
    return payload(e);
  },
});
export const fail = internalMutation({
  args: { id: v.id("events") },
  handler: async (ctx, { id }) => {
    const e = await ctx.db.get(id);
    if (!e || e.state !== "pending") return;
    if (e.attempts >= 5) {
      await ctx.db.patch(id, {
        state: "failed",
        lastError: "Delivery exhausted; retry from admin.",
      });
      return;
    }
    await ctx.db.patch(id, { lastError: "Delivery not confirmed; retry scheduled." });
    await ctx.scheduler.runAfter(
      Math.min(60_000 * 2 ** Math.max(0, e.attempts - 1), 15 * 60_000),
      internal.automation.dispatch,
      { id },
    );
  },
});
export const dispatch = internalAction({
  args: { id: v.id("events") },
  handler: async (ctx, { id }): Promise<void> => {
    const event: EventPayload | null = await ctx.runMutation(internal.automation.begin, { id });
    if (!event) return;
    try {
      const url = process.env.LENDLOOP_N8N_URL,
        secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
      if (!url || !url.startsWith("https://")) throw Error("HTTPS webhook missing");
      const payload = JSON.stringify(event);
      const response = await fetch(url, {
        method: "POST",
        headers: await signedHeaders(secret, payload),
        body: JSON.stringify({ payload }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw Error("Webhook failed");
      const updated: Doc<"events"> | null = await ctx.runQuery(internal.automation.get, { id });
      if (updated?.state !== "delivered") throw Error("Receipt missing");
    } catch {
      await ctx.runMutation(internal.automation.fail, { id });
    }
  },
});
export const overdue = internalMutation({
  args: {},
  handler: async (ctx): Promise<EventPayload[]> => {
    const day = utcDay();
    const rows = await ctx.db
      .query("loans")
      .withIndex("by_status_reminder", (q) => q.eq("status", "approved").lt("lastReminderDay", day))
      .filter((q) => q.lt(q.field("end"), day))
      .take(100);
    const pending: EventPayload[] = [];
    for (const loan of rows) {
      if (loan.lastReminderDay === day) continue;
      const id = await queueEvent(ctx, loan._id, "loan.overdue", loan.borrower, day);
      const e = await ctx.db.get(id);
      if (e && e.state === "pending") pending.push(payload(e));
    }
    return pending;
  },
});
export const receipt = internalMutation({
  args: {
    key: v.string(),
    loanId: v.id("loans"),
    kind: eventKind,
    reminderDay: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ duplicate: boolean; skipped?: boolean }> => {
    const event = await ctx.db
      .query("events")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
    assert(
      event &&
        event.loanId === args.loanId &&
        event.kind === args.kind &&
        event.reminderDay === args.reminderDay,
      "Unknown event.",
    );
    if (event.state === "delivered") return { duplicate: true };
    if (event.state === "skipped") return { duplicate: true, skipped: true };
    const loan = await ctx.db.get(event.loanId);
    assert(loan, "Unknown loan.");
    // The mock notification is a durable, atomically recorded in-app notification.
    // A returned loan is never sent a stale overdue reminder.
    if (
      event.kind === "loan.overdue" &&
      (loan.status !== "approved" || loan.end >= utcDay() || event.reminderDay !== utcDay())
    ) {
      await ctx.db.patch(event._id, { state: "skipped" });
      return { duplicate: false, skipped: true };
    }
    await ctx.db.patch(event._id, {
      state: "delivered",
      deliveredAt: Date.now(),
      lastError: undefined,
    });
    if (event.kind === "loan.overdue")
      await ctx.db.patch(loan._id, { lastReminderDay: event.reminderDay });
    return { duplicate: false };
  },
});
export const notifications = query({
  args: {},
  handler: async (ctx) => {
    const i = await requireUser(ctx);
    const list = await ctx.db
      .query("events")
      .withIndex("by_audience", (q) => q.eq("audience", i.subject))
      .order("desc")
      .take(50);
    return list
      .filter((e) => e.state === "delivered")
      .map((e) => ({ key: e.key, kind: e.kind, time: e.deliveredAt, loanId: e.loanId }));
  },
});
export const failures = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return (
      await ctx.db
        .query("events")
        .withIndex("by_state", (q) => q.eq("state", "failed"))
        .take(50)
    ).map((e) => ({ _id: e._id, key: e.key, attempts: e.attempts, lastError: e.lastError }));
  },
});
export const retry = mutation({
  args: { id: v.id("events") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const e = await ctx.db.get(id);
    assert(e && e.state === "failed", "Not a failed event.");
    await ctx.db.patch(id, { state: "pending", attempts: 0, lastError: undefined });
    await ctx.scheduler.runAfter(0, internal.automation.dispatch, { id });
  },
});
