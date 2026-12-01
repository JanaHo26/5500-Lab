# Security Audit & Threat Model — CampusHub Backend (Lab 10)

**Date:** 2026-11-30 · **Scope:** Express API in `src/` (routes, controllers,
services, middleware), its dependencies, the React client's API layer
(`client/src/api`), and the CI helper `scripts/auto-heal.ts` ·
**Method:** dependency scan (`npm audit`), static analysis
(`eslint-plugin-security`), manual code review against the OWASP Top 10
(2021), and a live attack probe against the running API. Raw scanner output
is in [security-scan-results.md](security-scan-results.md).

## 1. Summary

Before this audit **the reservation API had no authentication**. Anyone who
could reach it could list, create and cancel any student's reservations by
changing a user id in the URL or body. Several malformed inputs also crashed
the request handler with a 500. Three dependencies carried high or critical
advisories.

All findings rated Critical, High and Medium are fixed:

- JWT authentication (`src/middleware/auth.ts`) and owner checks on every
  reservation route.
- A sanitization layer (`src/middleware/sanitize.ts`) that blocks MongoDB
  operators, prototype-pollution keys and repeated query parameters, plus
  per-route body allowlists.
- Hardened error handling, body-size limits and security headers.
- Patched dependencies, with a CI gate that fails on new high-severity
  advisories or security lint warnings.

The fixes are covered by 55 new tests: 116 Jest tests in total, with 100%
line coverage of services, controllers and middleware. The Playwright E2E
suite still passes.

## 2. Threat model

**Assets:** students' reservation records (who booked what, when), the
availability of shared campus resources, and the integrity of the booking
data (no fake, stolen or silently cancelled bookings).

**Actors:**
- A signed-in student acting within their rights.
- A *malicious student* who has a valid account and wants to read, cancel or
  book for others.
- An *anonymous attacker* who can reach the API but has no account.
- A *compromised dependency*.

**Trust boundaries and entry points:**

| Entry point | Trust boundary | Auth after fix |
|---|---|---|
| `GET /api/v1/health` | Internet → API | public |
| `GET /api/v1/resources?type=&isAvailable=` | Internet → API → MongoDB | public (catalog) |
| `POST /api/v1/reservations` | Internet → API → MongoDB | JWT; owner taken from token |
| `PATCH /api/v1/reservations/:id/cancel` | Internet → API → MongoDB | JWT + reservation owner |
| `GET /api/v1/reservations/user/:userId` | Internet → API → MongoDB | JWT + `:userId` must be the caller |
| npm dependencies | supply chain → runtime | `npm audit` gate in CI |
| `scripts/auto-heal.ts` (CI) | AI model output → repo files / shell | allowlisted paths, no shell for git |

**Data flow:** browser (React) → Vite proxy → Express → middleware
(`securityHeaders` → `express.json` with a 10 kb limit → `sanitizeRequest` →
per-route `requireAuth` / owner check / `validateBody`) → controller →
service → Mongoose → MongoDB.

## 3. Findings (prioritized)

Severity reflects impact × ease of exploitation for this app.

| ID | Severity | OWASP 2021 | Finding | Location |
|---|---|---|---|---|
| V1 | **Critical** | A01 Broken Access Control · A07 Identification & Authentication Failures | No authentication on any reservation endpoint; anyone can act as any user. | `src/routes/reservation.routes.ts` |
| V2 | **Critical** | A01 (IDOR) | `PATCH /reservations/:id/cancel` cancels any reservation by id; `GET /reservations/user/:userId` returns anyone's bookings. | `reservation.routes.ts`, `reservation.controller.ts` |
| V3 | **High** | A01 / A04 Insecure Design (mass assignment) | Owner taken from client-controlled `body.userId`, so a user could book as someone else; unknown body fields passed through to the service. | `reservation.controller.ts` (`postReservation`) |
| V4 | **High** | A06 Vulnerable & Outdated Components | `cross-spawn` (critical), `mongoose` (high: `sanitizeFilter` bypass, prototype pollution) and `body-parser` (high: DoS) were vulnerable. | `package-lock.json` |
| V5 | **Medium** | A03 Injection (NoSQL) | Request values went into Mongoose with no type check. `{"$ne": null}` in `userId` reached the model and crashed with a 500; safety relied on schema casting alone. Query keys containing `$` were not rejected. | `reservation.service.ts`, `resource.controller.ts` |
| V6 | **Medium** | A04 / A05 (HTTP parameter pollution, unhandled exception) | `?type=ROOM&type=LAB` makes `req.query.type` an array, `type.trim is not a function` throws, and the request fails with a 500. | `resource.controller.ts` → `resource.service.ts` |
| V7 | **Medium** | A03 Injection (OS command, CWE-78) | `scripts/auto-heal.ts` built `git diff origin/${BASE_REF}...` and `git diff -- ${files}` as shell strings via `execSync`. | `scripts/auto-heal.ts` |
| V8 | **Low** | A05 Security Misconfiguration | Malformed JSON and oversized bodies returned 500 instead of 400/413 (noise in logs, hides real errors); 100 kb default body limit. | `src/middleware/errorHandler.ts`, `src/app.ts` |
| V9 | **Low** | A05 | `X-Powered-By: Express` sent; no `nosniff` / framing / CSP headers. | `src/app.ts` |
| V10 | **Info** | A08 Software & Data Integrity Failures | Prototype-pollution keys (`__proto__`, `constructor`) were not rejected from JSON bodies. Not exploitable in current code, but there was no defense in depth. | `src/app.ts` |

### Controller audit (Part 2, step 3)

Prompt: *"Analyze src/controllers/reservation.controller.ts for OWASP Top 10
security vulnerabilities, specifically checking for unhandled exceptions,
parameter pollution, and broken access controls. Produce a prioritized
vulnerability report."*

- **Broken access control:** all three handlers trusted identity from the
  request (`body.userId`, `params.userId`) and never checked who the caller
  was (V1–V3).
- **Unhandled exceptions:** Express 5 forwards rejected promises to the error
  handler, so nothing crashed the process. But non-string input (`body.userId`
  as an object, array query params) produced *unexpected* exceptions that
  surfaced as 500s (V5, V6), and body-parser errors were also mapped to 500
  (V8).
- **Parameter pollution:** the controllers handle `req.params.*` arriving as
  an array. `resource.controller.ts` cast `req.query.type as string`, which
  hid the array case from TypeScript (V6).

## 4. Remediation

| ID | Fix | Where | Verified by |
|---|---|---|---|
| V1 | `requireAuth`: needs `Authorization: Bearer <JWT>`; verifies HS256 **only** (blocks `alg:none` / algorithm confusion), issuer `campushub`, audience `campushub-api`, expiry, and that `sub` is a safe user id. Sends 401 with `WWW-Authenticate`. `JWT_SECRET` must be ≥ 32 characters; the server refuses to start without it. | `src/middleware/auth.ts`, `src/services/token.service.ts`, `src/app.ts` | `security.routes.test.ts` (V1 blocks: no token, wrong scheme, garbage, `alg:none`, wrong secret/issuer/audience, expired), `token.service.test.ts` |
| V2 | `requireReservationOwner` loads the reservation and requires `reservation.userId === token.sub` **before** the cancel controller runs (403 otherwise, 404 if missing or malformed id). `requireSelf` requires `:userId === token.sub`. | `src/middleware/auth.ts`, `src/routes/reservation.routes.ts` | `security.routes.test.ts` (V2: 403 on others' bookings, which stay active; owner can still cancel) |
| V3 | The owner always comes from the token. A body `userId` that differs gets 403. The controller copies only allowed fields. `validateBody` allowlists `resourceId`, `startTime`, `endTime` and optional `userId` (strings, ≤ 64 chars) and rejects anything else (e.g. `status`). | `reservation.controller.ts`, `src/middleware/sanitize.ts` | `security.routes.test.ts` (V3) |
| V4 | `npm audit fix`: `cross-spawn` 7.1.2, `mongoose` 9.13.1 (pinned `^9.13.1`), `body-parser` 2.4.0. CI runs `npm audit --audit-level=high` for backend and client. | `package.json`, `package-lock.json`, `.github/workflows/ci.yml` | `security-scan-results.md` §1 (0 high / 0 critical) |
| V5 | `sanitizeRequest` (global) rejects any key containing `$` or `.`, or named `__proto__`/`constructor`/`prototype`, anywhere in body, query or params (recursive, depth ≤ 10). It **rejects** instead of stripping: a silently altered request can still do something unintended, and Express 5's read-only `req.query` breaks strip-in-place libraries such as `express-mongo-sanitize`. `validateBody` ensures every field used in a query is a bounded-length string before Mongoose sees it. | `src/middleware/sanitize.ts`, `src/app.ts` | `security.routes.test.ts` (V4: operator objects, arrays, long strings, `type[$ne]`, `$where`, dotted keys, deep nesting, array bodies) |
| V6 | `sanitizeRequest` requires every query value to be a single string (400 otherwise). | `src/middleware/sanitize.ts` | `security.routes.test.ts` (V5) |
| V7 | git commands now use `execFileSync("git", [...args])`, with no shell. The AI model may write only files on the editable allowlist, which blocks path traversal and edits to tests or workflow files. | `scripts/auto-heal.ts` | `npm run lint` clean; code review |
| V8 | Error handler maps body-parser errors: invalid JSON → 400 `BAD_REQUEST`, too large → 413 `PAYLOAD_TOO_LARGE`, other 4xx kept with a generic message. Everything else is still a generic 500 that never echoes the internal message. Body limit is now 10 kb. | `src/middleware/errorHandler.ts`, `src/app.ts` | `security.routes.test.ts` (V6), `errorHandler.test.ts` |
| V9 | `app.disable("x-powered-by")`; `securityHeaders` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'`, `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: no-store`. | `src/middleware/securityHeaders.ts`, `src/app.ts` | `security.routes.test.ts` (V7) |
| V10 | Covered by `sanitizeRequest` (V5). | — | `security.routes.test.ts` (prototype-pollution cases) |

**Client changes:** the React app sends the token from
`client/.env.local` (`VITE_API_TOKEN`) on every request and reads the current
user from the token's `sub` claim instead of a hard-coded id. The server still
verifies everything, so the client decoding the token is only for display.

**Re-verification (Part 3, step 3):** `npm test` passes 116/116 (61 original
+ 55 new). `npm run test:e2e` passes (the Playwright suite now signs in with
a test-only key). `npm run lint` (with security rules) is clean.

## 5. Residual risks & recommendations

| Risk | Why it remains | Recommendation |
|---|---|---|
| No real login / identity provider | Tokens are minted by `npm run token` for development (refuses to run with `NODE_ENV=production`). | Integrate university SSO (OIDC) and issue tokens from it; add roles (student / staff) for RBAC on resource management. |
| Dev token is embedded in the client bundle | Vite inlines `VITE_API_TOKEN` at build time. | Never set `VITE_API_TOKEN` for production builds; replace with a login flow and HttpOnly cookies or an in-memory token. |
| No rate limiting / brute-force protection (A04/A07) | Out of scope for this lab. | Add `express-rate-limit` per IP and per user, especially on `POST /reservations`. |
| No token revocation | Stateless JWTs stay valid until expiry (1 h default). | Short expiry + refresh tokens, or a deny-list on logout. |
| 18 moderate advisories in Jest's dev toolchain | Only fix is a breaking downgrade; dev-only; not user-reachable. | Upgrade Jest when a patched release ships; CI fails on any new high. |
| Limited security logging (A09) | Errors are logged, but auth failures and 403s are not recorded for monitoring. | Log 401/403 events (user, route, IP), without tokens, to a central log with alerting. |
| HTTPS / CORS | Handled by deployment (reverse proxy); the API is same-origin through the Vite proxy in dev. | Enforce HTTPS + HSTS at the proxy; if a separate origin is ever needed, allowlist it explicitly in CORS. |
