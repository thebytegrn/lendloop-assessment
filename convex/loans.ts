import { v } from "convex/values";
import { query, mutation, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { assert, ensureMember, requireUser, requireAdmin, getMember } from "./lib/auth";
import { overlaps, utcDay, validateRange } from "./lib/dates";
import { queueEvent } from "./lib/outbox";
export const request = mutation({
  args: { toolId: v.id("tools"), start: v.string(), end: v.string() },
  handler: async (ctx, { toolId, start, end }) => {
    const i = await ensureMember(ctx);
    validateRange(start, end);
    const tool = await ctx.db.get(toolId);
    assert(tool && !tool.archived, "Listing unavailable.");
    assert(tool.owner !== i.subject, "You cannot borrow your own tool.");
    const rows = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect();
    assert(
      !rows.some(
        (l) =>
          l.status === "approved" && (l.end < utcDay() || overlaps(l.start, l.end, start, end)),
      ),
      "Those dates are unavailable.",
    );
    assert(
      !rows.some(
        (l) =>
          l.borrower === i.subject &&
          ["pending", "approved"].includes(l.status) &&
          overlaps(l.start, l.end, start, end),
      ),
      "You already have an overlapping request.",
    );
    const id = await ctx.db.insert("loans", {
      toolId,
      lender: tool.owner,
      borrower: i.subject,
      start,
      end,
      status: "pending",
      updatedAt: Date.now(),
    });
    await queueEvent(ctx, id, "request.created", tool.owner);
    return id;
  },
});
export const decide = mutation({
  args: { id: v.id("loans"), approve: v.boolean() },
  handler: async (ctx, { id, approve }) => {
    const i = await requireUser(ctx);
    const loan = await ctx.db.get(id);
    assert(loan && loan.lender === i.subject, "Only the lender can decide.");
    assert(loan.status === "pending", "This request has already been resolved.");
    if (approve) {
      const tool = await ctx.db.get(loan.toolId);
      assert(tool && !tool.archived, "Listing unavailable.");
      validateRange(loan.start, loan.end);
      const others = await ctx.db
        .query("loans")
        .withIndex("by_tool", (q) => q.eq("toolId", loan.toolId))
        .collect();
      // Convex transactions serialise concurrent decisions; indexed read participates in OCC.
      assert(
        !others.some(
          (l) =>
            l.status === "approved" &&
            (l.end < utcDay() || overlaps(l.start, l.end, loan.start, loan.end)),
        ),
        "Another loan blocks these dates.",
      );
    }
    await ctx.db.patch(id, { status: approve ? "approved" : "declined", updatedAt: Date.now() });
    await queueEvent(ctx, id, approve ? "request.approved" : "request.declined", loan.borrower);
  },
});
export const markReturned = mutation({
  args: { id: v.id("loans") },
  handler: async (ctx, { id }) => {
    const i = await requireUser(ctx);
    const loan = await ctx.db.get(id);
    assert(
      loan && (loan.lender === i.subject || loan.borrower === i.subject),
      "Not a participant in this loan.",
    );
    assert(loan.status === "approved", "Only approved loans can be returned.");
    assert(loan.start <= utcDay(), "A future loan cannot be returned yet.");
    await ctx.db.patch(id, { status: "returned", updatedAt: Date.now() });
    await queueEvent(
      ctx,
      id,
      "request.returned",
      i.subject === loan.lender ? loan.borrower : loan.lender,
    );
  },
});
export const cancel = mutation({
  args: { id: v.id("loans") },
  handler: async (ctx, { id }) => {
    const i = await requireUser(ctx);
    const loan = await ctx.db.get(id);
    assert(loan && loan.borrower === i.subject, "Only the borrower can cancel.");
    assert(loan.status === "pending", "Only pending requests can be cancelled.");
    await ctx.db.patch(id, { status: "cancelled", updatedAt: Date.now() });
    await queueEvent(ctx, id, "request.cancelled", loan.lender);
  },
});
async function view(ctx: QueryCtx, loan: Doc<"loans">, subject?: string) {
  const tool = await ctx.db.get(loan.toolId);
  const name =
    (await getMember(ctx, subject === loan.lender ? loan.borrower : loan.lender))?.displayName ??
    "Community member";
  const events = await ctx.db
    .query("events")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .collect();
  return {
    _id: loan._id,
    tool: tool?.name ?? "Removed listing",
    counterparty: name,
    start: loan.start,
    end: loan.end,
    status: loan.status,
    overdue: loan.status === "approved" && loan.end < utcDay(),
    activity: events.map((e) => ({
      kind: e.kind,
      state: e.state,
      time: e.deliveredAt ?? e.createdAt,
    })),
  };
}
export const outgoing = query({
  args: {},
  handler: async (ctx) => {
    const i = await requireUser(ctx);
    const list = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrower", i.subject))
      .order("desc")
      .take(100);
    return Promise.all(list.map((l) => view(ctx, l, i.subject)));
  },
});
export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const i = await requireUser(ctx);
    const list = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lender", i.subject))
      .order("desc")
      .take(100);
    return Promise.all(list.map((l) => view(ctx, l, i.subject)));
  },
});
export const adminLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const list = await ctx.db.query("loans").order("desc").take(100);
    return Promise.all(
      list.map(async (l) => ({
        ...(await view(ctx, l)),
        borrower: (await getMember(ctx, l.borrower))?.displayName ?? "Community member",
        lender: (await getMember(ctx, l.lender))?.displayName ?? "Community member",
      })),
    );
  },
});
