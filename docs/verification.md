# Verification record

Tested 28 December 2026 on Node.js 24.24, npm 11.21.3.

## Passed

- TypeScript: root `npm run typecheck` and Convex's own TypeScript validation during deployment.
- Automated tests: 16 passing across three suites: ten backend/HTTP/signature tests, two tests that execute the exported n8n Code-node JavaScript, and four client component tests with mocked Clerk and Convex hooks.
- Next.js production build both without configuration and with syntactically valid placeholder configuration. A real local production server returned HTTP 200 and the expected setup notice.
- Deployed schema and functions using the actual Convex CLI to an isolated self-hosted local Convex backend. Convex regenerated its typed API bindings, validated the schema, and installed all indexes.
- Real local Convex runtime smoke test: anonymous public listing initially empty; created a synthetic tool using a CLI-supplied test identity; anonymous public listing exposed only category/name; non-owner edit failed.
- Real local Convex HTTP action: unsigned overdue request returned 401; request signed independently using OpenSSL HMAC-SHA256 returned 200 with an empty events array.

## Not verified end-to-end

- Real Clerk sign-in / token issuance against a configured external Clerk application. Unit/integration tests use synthetic identity context; a real JWT issuer is still required to run the browser application.
- Import and activation of the three exports in a live n8n instance, external HTTPS connectivity, and delivery to a hosted Convex service. Code-node logic and signed HTTP endpoints passed separate tests; Docker was not available on the test machine. No external email, SMS, or real clinical records were used.
- Load testing beyond the assessment scope, actual production deployment, and a full browser E2E test across two real Clerk users.

The submitted source includes setup instructions, workflow exports, and Docker Compose; no live secrets, deployment state, or test identities are included.
