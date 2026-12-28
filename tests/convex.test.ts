import { convexTest } from "convex-test";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { sign, verify } from "../convex/lib/signature";
import { utcDay, validateRange } from "../convex/lib/dates";
const modules = import.meta.glob("../convex/**/*.{ts,js}", { eager: false });
const identity = (subject: string) => ({
  subject,
  tokenIdentifier: "https://clerk.example|" + subject,
  name: subject,
});
const sample = {
  name: "Cordless drill",
  category: "Power tools" as const,
  condition: "Good" as const,
  description: "18V drill, charger included.",
};
function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    lender: t.withIdentity(identity("lender")),
    borrower: t.withIdentity(identity("borrower")),
    other: t.withIdentity(identity("other")),
    admin: t.withIdentity(identity("admin")),
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
  vi.stubEnv("LENDLOOP_ADMIN_SUBJECTS", "admin");
  vi.stubEnv("LENDLOOP_CALLBACK_SECRET", "callback-secret-for-test-1234567890");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
describe("tool and loan access", () => {
  it("exposes only public name/category, requires auth for details", async () => {
    const { t, lender } = setup();
    await lender.mutation(api.tools.create, sample);
    expect(await t.query(api.tools.publicList, {})).toEqual([
      { name: sample.name, category: sample.category },
    ]);
    await expect(t.query(api.tools.browse, {})).rejects.toThrow("Sign in");
    await expect(t.mutation(api.tools.create, sample)).rejects.toThrow("Sign in");
  });
  it("validates ownership, admin privileges and trusted-lender status", async () => {
    const { lender, borrower, admin } = setup();
    const id = await lender.mutation(api.tools.create, sample);
    await expect(
      borrower.mutation(api.tools.update, { id, ...sample, name: "Changed" }),
    ).rejects.toThrow("own");
    await expect(borrower.mutation(api.tools.remove, { id })).rejects.toThrow("cannot remove");
    await expect(
      borrower.mutation(api.members.markTrusted, { toolId: id, trusted: true }),
    ).rejects.toThrow("Admin");
    await expect(borrower.query(api.loans.adminLoans, {})).rejects.toThrow("Admin");
    await admin.mutation(api.members.markTrusted, { toolId: id, trusted: true });
    expect((await borrower.query(api.tools.browse, {}))[0].trusted).toBe(true);
    await admin.mutation(api.tools.remove, { id });
    expect(await borrower.query(api.tools.browse, {})).toEqual([]);
  });
  it("validates dates, self-loans and duplicate requests", async () => {
    const { lender, borrower } = setup();
    const id = await lender.mutation(api.tools.create, sample);
    await expect(
      borrower.mutation(api.loans.request, { toolId: id, start: "2026-02-30", end: "2026-12-30" }),
    ).rejects.toThrow("valid dates");
    await expect(
      lender.mutation(api.loans.request, { toolId: id, start: "2026-12-28", end: "2026-12-29" }),
    ).rejects.toThrow("own tool");
    const req = { toolId: id, start: "2026-12-28", end: "2026-12-29" };
    await borrower.mutation(api.loans.request, req);
    await expect(borrower.mutation(api.loans.request, req)).rejects.toThrow("overlapping request");
  });
  it("enforces loan participation, lender decisions, overlap and return", async () => {
    const { t, lender, borrower, other } = setup();
    const tool = await lender.mutation(api.tools.create, sample);
    const req = { toolId: tool, start: "2026-12-28", end: "2026-12-29" };
    const first = await borrower.mutation(api.loans.request, req),
      second = await other.mutation(api.loans.request, req);
    await expect(borrower.mutation(api.loans.decide, { id: first, approve: true })).rejects.toThrow(
      "lender",
    );
    await expect(lender.mutation(api.tools.remove, { id: tool })).rejects.toThrow("Resolve");
    await lender.mutation(api.loans.decide, { id: first, approve: true });
    expect(await t.query(api.tools.publicList, {})).toEqual([]);
    await expect(lender.mutation(api.loans.decide, { id: second, approve: true })).rejects.toThrow(
      "blocks",
    );
    await expect(other.mutation(api.loans.markReturned, { id: first })).rejects.toThrow(
      "participant",
    );
    expect((await other.query(api.loans.outgoing, {})).map((r) => r._id)).toEqual([second]);
    await borrower.mutation(api.loans.markReturned, { id: first });
    expect((await borrower.query(api.loans.outgoing, {}))[0].status).toBe("returned");
    expect(await t.query(api.tools.publicList, {})).toHaveLength(1);
    await lender.mutation(api.loans.decide, { id: second, approve: true });
  });
  it("models cancellation, and cannot change terminal requests", async () => {
    const { lender, borrower } = setup();
    const tool = await lender.mutation(api.tools.create, sample);
    const id = await borrower.mutation(api.loans.request, {
      toolId: tool,
      start: "2026-12-28",
      end: "2026-12-30",
    });
    await borrower.mutation(api.loans.cancel, { id });
    await expect(lender.mutation(api.loans.decide, { id, approve: true })).rejects.toThrow(
      "resolved",
    );
  });
});
describe("automation and privacy", () => {
  it("writes an idempotent user-scoped receipt and rejects altered event fields", async () => {
    const { t, lender, borrower, other } = setup();
    const tool = await lender.mutation(api.tools.create, sample);
    const loanId = await borrower.mutation(api.loans.request, {
      toolId: tool,
      start: "2026-12-28",
      end: "2026-12-29",
    });
    const key = "request.created:" + loanId;
    const args = { key, loanId, kind: "request.created" as const };
    await expect(
      t.mutation(internal.automation.receipt, { ...args, kind: "request.declined" }),
    ).rejects.toThrow("Unknown event");
    expect(await t.mutation(internal.automation.receipt, args)).toEqual({ duplicate: false });
    expect(await t.mutation(internal.automation.receipt, args)).toEqual({ duplicate: true });
    expect(await lender.query(api.automation.notifications, {})).toHaveLength(1);
    expect(await borrower.query(api.automation.notifications, {})).toEqual([]);
    expect(await other.query(api.automation.notifications, {})).toEqual([]);
  });
  it("produces one overdue reminder per day and one durable receipt", async () => {
    const { t, lender, borrower } = setup();
    const tool = await lender.mutation(api.tools.create, sample);
    const loanId = await borrower.mutation(api.loans.request, {
      toolId: tool,
      start: "2026-12-28",
      end: "2026-12-28",
    });
    await lender.mutation(api.loans.decide, { id: loanId, approve: true });
    vi.setSystemTime(new Date("2026-12-29T10:00:00Z"));
    const [event] = await t.mutation(internal.automation.overdue, {});
    expect(event).toEqual({
      key: "loan.overdue:" + loanId + ":2026-12-29",
      loanId,
      kind: "loan.overdue",
      reminderDay: "2026-12-29",
    });
    expect(await t.mutation(internal.automation.overdue, {})).toEqual([event]);
    expect(await t.mutation(internal.automation.receipt, event)).toEqual({ duplicate: false });
    expect(await t.mutation(internal.automation.receipt, event)).toEqual({ duplicate: true });
    expect(await t.mutation(internal.automation.overdue, {})).toEqual([]);
    expect((await borrower.query(api.automation.notifications, {})).length).toBe(1);
    vi.setSystemTime(new Date("2026-12-30T10:00:00Z"));
    const [next] = await t.mutation(internal.automation.overdue, {});
    expect(next.reminderDay).toBe("2026-12-30");
    await borrower.mutation(api.loans.markReturned, { id: loanId });
    expect(await t.mutation(internal.automation.receipt, next)).toEqual({
      duplicate: false,
      skipped: true,
    });
  });
  it("fails closed on missing, stale, or altered signatures", async () => {
    const secret = process.env.LENDLOOP_CALLBACK_SECRET!,
      body = JSON.stringify({ operation: "overdue" }),
      ts = Date.now().toString();
    const digest = await sign(secret, ts, body);
    expect(await verify(secret, ts, body, digest)).toBe(true);
    expect(await verify(secret, ts, body + " ", digest)).toBe(false);
    expect(await verify(secret, ts, body, digest, Date.now() + 301000)).toBe(false);
    expect(await verify("", ts, body, digest)).toBe(false);
  });
  it("protects actual HTTP route with signed body", async () => {
    const { t } = setup();
    const body = JSON.stringify({ operation: "overdue" }),
      ts = Date.now().toString();
    expect((await t.fetch("/automation/overdue", { method: "POST", body })).status).toBe(401);
    const signature = await sign(process.env.LENDLOOP_CALLBACK_SECRET!, ts, body);
    const headers = { "X-LendLoop-Timestamp": ts, "X-LendLoop-Signature": signature };
    const response = await t.fetch("/automation/overdue", { method: "POST", body, headers });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ events: [] });
    expect(
      (await t.fetch("/automation/overdue", { method: "POST", body: body + " ", headers })).status,
    ).toBe(401);
  });
  it("exhausts retries into admin-visible failures and supports explicit retry", async () => {
    const { t, lender, borrower, admin } = setup();
    const tool = await lender.mutation(api.tools.create, sample);
    const loan = await borrower.mutation(api.loans.request, {
      toolId: tool,
      start: "2026-12-28",
      end: "2026-12-29",
    });
    const event = await t.run(async (ctx) =>
      ctx.db
        .query("events")
        .withIndex("by_key", (q) => q.eq("key", "request.created:" + loan))
        .unique(),
    );
    for (let i = 0; i < 5; i++) {
      await t.mutation(internal.automation.begin, { id: event!._id });
      await t.mutation(internal.automation.fail, { id: event!._id });
    }
    expect((await admin.query(api.automation.failures, {}))[0].attempts).toBe(5);
    await expect(lender.query(api.automation.failures, {})).rejects.toThrow("Admin");
    await admin.mutation(api.automation.retry, { id: event!._id });
    expect(await admin.query(api.automation.failures, {})).toEqual([]);
  });
});
