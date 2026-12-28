# LendLoop

**Share more. Buy less.** A small neighbourhood tool-lending board with secure, reliable workflow automation.

LendLoop is a self-contained assessment project using Next.js App Router, TypeScript, Clerk, Convex and n8n. It demonstrates real-time lending requests, transactional reservation checks, server-enforced authorization, and an asynchronous notification outbox.

## Quickstart

### 1. Install

Node.js 22.12+ (tested using Node 24) and npm, a Clerk development application, a Convex deployment, and Docker or an n8n instance are needed.

```sh
npm ci
cp .env.example .env.local
npx convex dev
```

Use a Convex **cloud development** deployment if testing webhooks with n8n. Local Convex is sufficient for developing and running functions, but does not accept incoming external webhooks. The CLI updates `.env.local` and generates API types. If the auth configuration reports that the issuer is unset during the first push, follow Step 2 and rerun the command. Keep the process running.

### 2. Clerk + Convex auth

1. In the Clerk dashboard create a development application and enable email/password or your preferred sign-in method. Copy the publishable and secret keys to `.env.local` as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
2. Create the **Convex** JWT template (template name **convex**, audience `convex`). Copy the frontend API/issuer URL from Clerk and set it server-side:
   ```sh
   npx convex env set CLERK_JWT_ISSUER_DOMAIN 'https://YOUR_CLERK_ISSUER'
   ```
3. Confirm `NEXT_PUBLIC_CONVEX_URL` points to the chosen deployment, sync functions with `npx convex dev`, then run `npm run dev`. Visit http://localhost:3000. The public list reads Convex, and the Clerk modal handles login and registration.
4. To create an admin, sign up a test account through Clerk, find its immutable Clerk user ID in the Clerk dashboard, and configure it at the backend: `npx convex env set LENDLOOP_ADMIN_SUBJECTS 'user_ID'`. Use comma-separated IDs if needed. This flag is never read from client-editable metadata. The admin navigation appears only after a server-authorized query. A test lender and borrower (different Clerk IDs) can exercise the regular workflows.

No real personal information or credentials are included. Without setup, the app displays a configuration notice rather than pretending auth is enabled.

### 3. n8n setup

Create two **independent** secrets, one for each direction, at least 32 random bytes:

```sh
openssl rand -hex 32    # Convex -> n8n request webhook key
openssl rand -hex 32    # n8n -> Convex API callback key
openssl rand -hex 32    # distinct n8n encryption key
```

Set the first two on Convex:

```sh
npx convex env set LENDLOOP_WEBHOOK_SECRET '<first random key>'
npx convex env set LENDLOOP_CALLBACK_SECRET '<second random key>'
```

For the included compose configuration, copy `.env.n8n.example` to `.env.n8n` and fill in:

- the same directional keys and a third encryption key,
- `CONVEX_SITE_URL` (the `.convex.site` HTTP action URL, **not** `.convex.cloud`), no trailing slash,
- `N8N_PUBLIC_WEBHOOK_URL`, an HTTPS base URL you control. The Compose port is loopback-only; expose **only the webhook path** behind your TLS reverse proxy or a temporary authenticated environment with a publicly reachable webhook. Do not expose the editor publicly.

```sh
docker compose --env-file .env.n8n up -d
```

Open the n8n editor at localhost:5678. Create its local administrator, then import all three workflow JSONs from `workflows/`:

1. **Operational error log** first.
2. **Request notification** and **Daily overdue reminders**.
3. In each of the two operational workflow settings, select the imported error workflow (some import methods regenerate IDs). Publish/activate both workflows. The scheduled workflow runs daily at 09:00 UTC; manual execution is useful for testing.
4. Copy the production webhook URL ending in `/webhook/lendloop-request` into Convex:
   ```sh
   npx convex env set LENDLOOP_N8N_URL 'https://YOUR_N8N_HOST/webhook/lendloop-request'
   ```

The JSON exports store only environment variable references. No secrets, real recipient details or pinned request data are present. The Code nodes require the `crypto` built-in and controlled read access to the isolated n8n environment. Keep this instance private and allow only trusted workflow editors. In production, move secrets into a restricted credentials/secret-management integration, segregate the runner, and avoid broadly granting Code nodes environment access.

### 4. Walkthrough

- Logged out: list available tool names and categories; no owner identifiers, conditions or descriptions. Sign in with Clerk.
- Lender: create, edit and remove their own tools. Listings contain name, category, condition and description. An owner cannot remove a listing while pending or approved loans exist.
- Borrower: browse/category filter/search, choose dates, request a tool. Check **My requests**.
- Lender: open **Incoming requests**, approve or decline. A conflicting approved reservation or an overdue unreturned tool blocks approval and borrowing. Once a loan starts, either participant can mark it returned.
- Admin: view listings and loans, archive listings, mark/revoke Trusted Lender and retry exhausted notification deliveries.
- Notifications: the mock notification is a durable in-app record visible only to the intended user. Loan cards show recent automation status. n8n receives no names, emails or actual messages.
- For overdue testing, create and approve a loan with today's dates; wait until the next UTC day, or use a separate test deployment with an imported synthetic expired loan. Run the scheduled workflow twice and verify exactly one reminder appears that day. Never change production data solely to demonstrate behavior.

## Architecture

```text
Browser: Next.js / React  <---- Clerk identity (JWT)
        |
        | validated authenticated Convex calls
        v
Convex schema & transactional mutations
        | tools, members, loans, events (outbox)
        | scheduler / HMAC signed event envelope
        v
n8n request webhook -> validate -> signed receipt
        |                               |
        +--- daily scheduled fetch -----+--- Convex HTTP actions
                                         -> atomic notification receipt
```

- `convex/tools.ts`: public projection, protected browse, owner CRUD and moderation.
- `convex/loans.ts`: request lifecycle, participant checks, date/overlap validation and atomic decisions.
- `convex/members.ts`: subject-based profiles and server-declared admin role.
- `convex/automation.ts`: transactional outbox; backoff and admin retry; daily overdue events; idempotent receipts.
- `convex/http.ts`, `convex/lib/signature.ts`: signed integration endpoints.
- `components/LendLoop.tsx`: responsive public board, workspace, request management, notification inbox and admin oversight.
- `workflows/*.json`: importable n8n workflows. `scripts/generate-workflows.py` reproduces the exports.
- `tests/`: Convex function and HTTP route tests, execution of exported n8n Code-node JS, and mocked client UI tests.

## Security and privacy decisions

**Authentication and least privilege.** Clerk issues a JWT signed by the configured issuer and audience; Convex validates it. Every privileged function resolves identity from auth context. Ownership and loan participants are derived server-side, not supplied by the client. Admin IDs live in backend environment configuration. Public availability intentionally returns only name/category. All loan views are scoped to borrower or lender unless a server check authorizes admin access.

**Data minimization.** The automation event contains a deterministic event key, opaque loan ID, event kind, and a UTC reminder date only when applicable. No emails, contact details, owner name, or description leave Convex. The recipient is resolved from the stored event and the notification becomes a user-scoped in-app record. A healthcare adaptation would use strict tenant isolation and redact patient-identifying payloads from queues and logs; no clinical information belongs in general automation messages.

**Signed transport.** Both directions use HTTPS and HMAC-SHA256 with independent secrets. The signature input is the millisecond timestamp, a period and the exact UTF-8 payload string. Convex sends a JSON envelope containing that string, so n8n can verify the same bytes after parsing. n8n sends the exact serialized JSON body back to Convex. Constant-time comparisons and a ±5-minute freshness window reject altered or stale payloads. Signatures are not a substitute for TLS. Unknown event keys or field mismatches fail closed.

**Reliability and replay.** A loan transition and its outbox insert happen in the same database transaction. A Convex action dispatches the event asynchronously; failed sends or missing receipts retry with capped exponential backoff (five attempts). n8n HTTP request nodes retry three times, and an error workflow logs a minimal operational error. Each receipt writes the delivery outcome atomically using the stable event key; retries do not duplicate notifications. The daily scan creates a unique event per loan/day and the receipt updates the last-reminder date. Returning a tool prevents stale overdue reminders. The exact event is recorded in the notification inbox rather than sending an external email; this is an intentional, durable mock delivery. No external messaging credential is required.

**Concurrent requests.** Convex serializable transactions and indexed reads guard approval against simultaneous overlapping requests. Date ranges are inclusive UTC calendar dates, capped to 31 days; date validation and state transitions happen on the server.

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The tests cover unauthorized reads and mutations, ownership/admin checks, invalid dates, duplicates, overlap checks, state transitions, per-user notification visibility, replay-safe receipts, overdue repeat/return behavior, stale/tampered signatures, HTTP action authentication, failed delivery recovery, and actual exported workflow Code-node logic. CI runs these checks on pull requests.

**Integration boundaries:** hosted Clerk sign-in and an active n8n instance require their own configuration. The test suite uses synthetic identities and local function execution; it does not assert that a real email or production webhook was delivered. See `docs/verification.md` for exactly what was exercised.

## Production follow-up

This is intentionally a small assessment app, not a clinical product. Before deploying to production:

- Replace the environment admin allowlist with audited organization-scoped roles and admin lifecycle controls; introduce tenant isolation, consent/data retention/deletion, and privileged operation audit trails.
- Add pagination/index strategies for large inventories, loans and daily reminder scans (current UI/scans are bounded to 100 records). Add rate limiting, abuse/reporting flows, pickup coordination, equitable conflict handling, and observability (structured redacted logs, delivery latency/error dashboards, alerts and replay tooling).
- Run a staging integration suite with real Clerk JWTs, deployed Convex HTTP actions, n8n schedule/webhook and network failure scenarios; enforce HTTPS, secret rotation and incident response practices. Use resilient notification provider idempotency keys before adding external email/SMS.
- Add backup and disaster-recovery exercises, security review, dependency monitoring, accessibility and cross-browser E2E coverage. For healthcare, do a formal privacy/security risk assessment and verify contractual and regulatory safeguards before handling protected data.

## Source references

- [Convex + Clerk](https://docs.convex.dev/auth/clerk)
- [Convex testing](https://docs.convex.dev/testing/overview)
- [n8n workflow exports](https://docs.n8n.io/workflows/export-import/)

AI-assisted implementation: this assessment permits LLM coding assistance. The human applicant should review the source and be prepared to discuss the architecture, tests, limitations and decisions during the technical interview.
