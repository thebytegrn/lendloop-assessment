import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { category, condition } from "./schema";
import { ensureMember, getMember, requireUser, requireAdmin, assert, isAdmin } from "./lib/auth";
import { utcDay } from "./lib/dates";
import { cleanText } from "./lib/content";
const fields = { name: v.string(), category, condition, description: v.string() };
const sanitize = (args: { name: string; description: string }) => ({
  name: cleanText(args.name, "Name", 2, 80),
  description: cleanText(args.description, "Description", 3, 600),
});
export const publicList = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_archived", (q) => q.eq("archived", false))
      .take(100);
    const today = utcDay();
    const available = await Promise.all(
      tools.map(async (t) => {
        const loans = await ctx.db
          .query("loans")
          .withIndex("by_tool", (q) => q.eq("toolId", t._id))
          .collect();
        return loans.some((l) => l.status === "approved" && l.start <= today)
          ? null
          : { name: t.name, category: t.category };
      }),
    );
    return available.filter((x) => x !== null);
  },
});
export const browse = query({
  args: { category: v.optional(category) },
  handler: async (ctx, { category: filter }) => {
    const i = await requireUser(ctx);
    const rows = await ctx.db
      .query("tools")
      .withIndex("by_archived", (q) => q.eq("archived", false))
      .take(100);
    return await Promise.all(
      rows
        .filter((t) => !filter || t.category === filter)
        .map(async (t) => {
          const loans = await ctx.db
            .query("loans")
            .withIndex("by_tool", (q) => q.eq("toolId", t._id))
            .collect();
          const blocked = loans
            .filter((l) => l.status === "approved")
            .map((l) => ({ start: l.start, end: l.end }));
          const member = await getMember(ctx, t.owner);
          return {
            _id: t._id,
            name: t.name,
            category: t.category,
            condition: t.condition,
            description: t.description,
            mine: t.owner === i.subject,
            trusted: member?.trusted ?? false,
            available: !blocked.some((l) => l.start <= utcDay()),
            reserved: blocked,
          };
        }),
    );
  },
});
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const i = await requireUser(ctx);
    return (
      await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("owner", i.subject))
        .take(100)
    )
      .filter((t) => !t.archived)
      .map(({ _id, name, category, condition, description }) => ({
        _id,
        name,
        category,
        condition,
        description,
      }));
  },
});
export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const i = await ensureMember(ctx);
    return ctx.db.insert("tools", {
      ...args,
      ...sanitize(args),
      owner: i.subject,
      archived: false,
    });
  },
});
export const update = mutation({
  args: { id: v.id("tools"), ...fields },
  handler: async (ctx, { id, ...args }) => {
    const i = await requireUser(ctx);
    const tool = await ctx.db.get(id);
    assert(
      tool && !tool.archived && tool.owner === i.subject,
      "You can only edit your own active listings.",
    );
    await ctx.db.patch(id, { ...args, ...sanitize(args) });
  },
});
export const remove = mutation({
  args: { id: v.id("tools") },
  handler: async (ctx, { id }) => {
    const i = await requireUser(ctx);
    const t = await ctx.db.get(id);
    assert(
      t && !t.archived && (t.owner === i.subject || isAdmin(i.subject)),
      "You cannot remove this listing.",
    );
    // Owner cannot delete a listing while there is a pending or active loan.
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", id))
      .collect();
    if (!isAdmin(i.subject))
      assert(
        !loans.some((l) => ["pending", "approved"].includes(l.status)),
        "Resolve active and pending requests first.",
      );
    await ctx.db.patch(id, { archived: true });
  },
});
export const adminList = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("tools").order("desc").take(100);
    return await Promise.all(
      rows.map(async (t) => ({
        _id: t._id,
        name: t.name,
        category: t.category,
        archived: t.archived,
        trusted: (await getMember(ctx, t.owner))?.trusted ?? false,
        lender: (await getMember(ctx, t.owner))?.displayName ?? "Community member",
      })),
    );
  },
});
