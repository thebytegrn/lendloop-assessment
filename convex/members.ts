import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { ensureMember, getMember, isAdmin, requireAdmin, requireUser, assert } from "./lib/auth";
export const register = mutation({
  args: {},
  handler: async (ctx) => {
    await ensureMember(ctx);
  },
});
export const me = query({
  args: {},
  handler: async (ctx) => {
    const i = await requireUser(ctx);
    const member = await getMember(ctx, i.subject);
    return {
      displayName: member?.displayName ?? i.name ?? "Community member",
      admin: isAdmin(i.subject),
      trusted: member?.trusted ?? false,
    };
  },
});
export const markTrusted = mutation({
  args: { toolId: v.id("tools"), trusted: v.boolean() },
  handler: async (ctx, { toolId, trusted }) => {
    await requireAdmin(ctx);
    const tool = await ctx.db.get(toolId);
    assert(tool, "Tool not found.");
    const member = await getMember(ctx, tool.owner);
    assert(member, "Lender not found.");
    await ctx.db.patch(member._id, { trusted });
  },
});
