// @vitest-environment node
// Execute the actual exported n8n Code-node JavaScript in a Node-compatible VM.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
const env = {
  LENDLOOP_WEBHOOK_SECRET: "webhook-secret-for-test-123456789000",
  LENDLOOP_CALLBACK_SECRET: "callback-secret-for-test-123456789000",
  CONVEX_SITE_URL: "https://test.convex.site",
};
const load = (file: string) =>
  JSON.parse(readFileSync(new URL("../workflows/" + file, import.meta.url), "utf8"));
const execute = (flow: string, node: string, json: unknown) => {
  const n = load(flow).nodes.find((n: { name: string }) => n.name === node);
  const fn = new Function("require", "$env", "$input", "Buffer", n.parameters.jsCode);
  return fn(createRequire(import.meta.url), env, { first: () => ({ json }) }, Buffer);
};
const signature = (secret: string, ts: string, body: string) =>
  createHmac("sha256", secret)
    .update(ts + "." + body)
    .digest("hex");
describe("exported n8n code nodes", () => {
  it("validates a signed request, strips metadata, signs receipt", () => {
    const payload = JSON.stringify({
        key: "request.created:loan123",
        loanId: "loan123",
        kind: "request.created",
      }),
      ts = String(Date.now());
    const inJson = {
      body: { payload },
      headers: {
        "x-lendloop-timestamp": ts,
        "x-lendloop-signature": signature(env.LENDLOOP_WEBHOOK_SECRET, ts, payload),
      },
    };
    const [{ json }] = execute("01-request-notification.json", "Verify and sign receipt", inJson);
    expect(JSON.parse(json.body)).toEqual(JSON.parse(payload));
    expect(json.signature).toBe(signature(env.LENDLOOP_CALLBACK_SECRET, json.timestamp, json.body));
    expect(() =>
      execute("01-request-notification.json", "Verify and sign receipt", {
        ...inJson,
        body: { payload: payload + " " },
      }),
    ).toThrow("Invalid signature");
    expect(() =>
      execute("01-request-notification.json", "Verify and sign receipt", {
        ...inJson,
        headers: { ...inJson.headers, "x-lendloop-timestamp": String(Date.now() - 301000) },
      }),
    ).toThrow("Invalid signed request");
  });
  it("signs daily scan and returns one signed receipt per overdue event", () => {
    const [{ json }] = execute("02-overdue-reminders.json", "Sign daily scan", {});
    expect(JSON.parse(json.body)).toEqual({ operation: "overdue" });
    const event = {
      key: "loan.overdue:loan123:2026-12-29",
      loanId: "loan123",
      kind: "loan.overdue",
      reminderDay: "2026-12-29",
    };
    const result = execute("02-overdue-reminders.json", "Sign overdue receipts", {
      events: [event],
    });
    expect(JSON.parse(result[0].json.body)).toEqual(event);
    expect(result[0].json.signature).toBe(
      signature(env.LENDLOOP_CALLBACK_SECRET, result[0].json.timestamp, result[0].json.body),
    );
    expect(execute("02-overdue-reminders.json", "Sign overdue receipts", { events: [] })).toEqual(
      [],
    );
  });
});
