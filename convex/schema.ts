import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const category = v.union(
  v.literal("Power tools"),
  v.literal("Garden"),
  v.literal("Hand tools"),
  v.literal("Camping"),
  v.literal("Cleaning"),
  v.literal("Other"),
);
export const condition = v.union(v.literal("Like new"), v.literal("Good"), v.literal("Fair"));
export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned"),
  v.literal("cancelled"),
);
export const eventKind = v.union(
  v.literal("request.created"),
  v.literal("request.approved"),
  v.literal("request.declined"),
  v.literal("request.returned"),
  v.literal("request.cancelled"),
  v.literal("loan.overdue"),
);
export default defineSchema({
  members: defineTable({
    subject: v.string(),
    displayName: v.string(),
    trusted: v.boolean(),
  }).index("by_subject", ["subject"]),
  tools: defineTable({
    owner: v.string(),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    archived: v.boolean(),
  })
    .index("by_owner", ["owner"])
    .index("by_archived", ["archived"]),
  loans: defineTable({
    toolId: v.id("tools"),
    lender: v.string(),
    borrower: v.string(),
    start: v.string(),
    end: v.string(),
    status: loanStatus,
    updatedAt: v.number(),
    lastReminderDay: v.optional(v.string()),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrower"])
    .index("by_lender", ["lender"])
    .index("by_status_end", ["status", "end"])
    .index("by_status_reminder", ["status", "lastReminderDay", "end"]),
  events: defineTable({
    key: v.string(),
    loanId: v.id("loans"),
    kind: eventKind,
    audience: v.string(),
    createdAt: v.number(),
    state: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    attempts: v.number(),
    deliveredAt: v.optional(v.number()),
    reminderDay: v.optional(v.string()),
    lastError: v.optional(v.string()),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"])
    .index("by_audience", ["audience"])
    .index("by_state", ["state"]),
});
