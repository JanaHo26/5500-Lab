# AGENTS.md

If a request conflicts with these rules, ask me first instead of ignoring them.

## Tech Stack

- TypeScript only, no `.js` files in `src/`. Backend: Node.js + Express + MongoDB via Mongoose.
- Allowed packages: `typescript`, `ts-node`, `@types/node`, `express`, `@types/express`, `mongoose`, `dotenv`, `jsonwebtoken` (+ `@types/jsonwebtoken`), `eslint`, `eslint-plugin-security`, `prettier`, for tests only (devDependencies) `jest`, `ts-jest`, `@types/jest`, `supertest`, `@types/supertest`, `mongodb-memory-server`, for linting only `typescript-eslint`, `@eslint/js`, and for E2E only `@playwright/test`. Ask before adding any other.

## Architecture

- **routes/** — maps URL + HTTP method to a controller. No logic.
- **controllers/** — request/response and status codes. No direct database calls. No try/catch: `async` handlers just `await` the service and respond.
- **services/** — business logic. The only layer that talks to the database. No `req`/`res`.
- **models/** — Mongoose schemas.
- **types/** — API types shared with the client. The client imports these files, so they must not import mongoose, express or models.
- **errors/** — `AppError.ts`: expected errors are thrown as `AppError` subclasses (`ValidationError`, `ConflictError`, `NotFoundError`).
- **middleware/** — `errorHandler.ts` is the only place errors become responses: `AppError` keeps its status, anything else is a 500, always `{ code, message }`. `auth.ts` and `sanitize.ts` may call services, never models.
- **config/** — env variables, DB connection.

## Coding Standards

- Explicit types for every function's parameters and return value.
- Never use `any`. Use `unknown` and narrow it, or define an interface.
- No unhandled promises. Let errors propagate (Express 5 forwards rejected async handlers to the error handler).
- Keep functions small and single-purpose.
- Follow eslint/prettier formatting.

## Testing

- `npm test` runs every suite: Jest (unit + Supertest integration) and then Playwright E2E. `npm run test:unit` runs Jest only. `npm run test:coverage` must stay at 80%+ statements and branches for `src/services/`, `src/controllers/` and `src/middleware/`.
- Tests live next to the code: `src/services/__tests__/`, `src/routes/__tests__/` (Supertest against `app`), `src/controllers/__tests__/`.
- `src/test/globalSetup.ts` starts one `mongodb-memory-server` for the whole run. `src/test/setup.ts` gives each test file its own database on it and clears it between tests. Never point tests at the real `MONGODB_URI`.
- Keep `runtimeAdapters: { os }` in the `mongoose.connect` call in `src/test/setup.ts`. MongoDB driver 7.6+ loads `os` with a dynamic `import()` that silently fails inside Jest, and MongoDB 8 then rejects the connection with "Missing required sub-document 'driver'". When a connection hangs or times out in tests, shorten `serverSelectionTimeoutMS` to see the real error before changing anything else.
- `src/app.ts` only listens and connects when run directly, so tests import `app` without side effects. Keep it that way.
- Don't write only happy-path tests. Every new service function also needs tests for missing/invalid input, exact boundaries (to the millisecond for times), not-found ids, and concurrent calls where data can conflict.
- A failing test that exposes a real bug means fixing the code, not loosening the test.

## Security rules (see docs/security-audit.md)

- Every route that reads or changes a user's data runs `requireAuth` (src/middleware/auth.ts). The user id comes **only** from `req.user` (the verified JWT), never from `req.body`, `req.query` or `req.params`.
- Routes on a specific reservation also run `requireReservationOwner`; `/reservations/user/:userId` runs `requireSelf`. New owner-scoped resources need the same kind of check (no IDOR).
- Every JSON route declares its fields with `validateBody` (src/middleware/sanitize.ts): only listed fields, strings with a max length. Never pass `req.body` straight into a Mongoose query or `create`.
- Don't remove `sanitizeRequest`, the 10kb body limit or `securityHeaders` from src/app.ts.
- Secrets come from env only (`JWT_SECRET` ≥ 32 chars, `MONGODB_URI`). Never commit `.env` or `client/.env.local`, and never log tokens.
- No shell string interpolation: use `execFileSync(cmd, [args])` instead of `execSync(`...${x}...`)`.
- `npm run lint` runs eslint-plugin-security with `--max-warnings 0`. Fix findings; only suppress a real false positive, on that one line, with `-- <reason>`.
- CI fails on any `npm audit` advisory rated high or critical. Don't lower the level to get a build through.
- Every security fix gets a regression test in `src/routes/__tests__/security.routes.test.ts`.

## E2E tests (Playwright + BDD)

- Acceptance criteria live in `e2e/scenarios/reservation.feature` (Gherkin). Write or update the scenario first, then the spec in `e2e/*.spec.ts`. Each Gherkin step is a `test.step` with the same wording.
- Locators must be user-facing: `getByRole`, `getByLabel`, `getByText`. No CSS classes, ids or XPath. If a test can't find an element that way, fix the UI's semantics (labels, roles, `aria-label`) instead of reaching for a brittle selector.
- Use `await expect(...)` assertions for anything async. Never use fixed sleeps.
- `npm run test:e2e` boots both servers via `playwright.config.ts`: `e2e/support/server.ts` (real Express app + in-memory MongoDB with seed data, port 3100) and the Vite dev server on 5174 proxying to it. Every test calls `POST /api/__e2e__/reset` first. That route exists only in the E2E server, never in `src/`.
- Tests run one at a time (`workers: 1`) because they share one database.

## CI (.github/workflows/ci.yml)

- Every push to `main` and every PR into `main` runs `npm audit --audit-level=high`, `npm run lint` (config in `eslint.config.mjs`), `npm run test:unit`, then a separate `e2e` job with Playwright on Chromium, Firefox and WebKit. Keep all of them green before merging.
- If Jest fails on a PR, the `auto-fix` job runs `scripts/auto-heal.ts`: it sends the failure log, the PR's `src/` diff and the changed source files to an AI model, applies the patch to non-test `src/` files only, re-runs Jest, and opens a PR from `fix/auto-heal-<run id>` into the broken branch.
- The model key is the `AI_API_KEY` repo secret (free Google Gemini key by default; `AI_MODEL` / `AI_ENDPOINT` repo variables switch providers). Never put keys in code.
- Auto-heal PRs are never merged unreviewed: check the diff fixes the root cause, that no test was changed or weakened, and record that review in the PR's Audit Log section.

## Frontend (client/)

React + TypeScript + Vite. Only `.ts`/`.tsx` in `client/src/`.

- Functional components only, each with an explicit props interface.
- Data fetching and mutation logic goes in `client/src/hooks/`. Components only render and call hooks. No API calls inside JSX.
- Style with CSS modules or plain CSS, consistently.
- Allowed packages: `react`, `vite`, `axios` (plus the tooling already in `client/package.json`). Ask before adding any other.
- API calls live in `client/src/api/`. Types come from the backend's `src/types/` (don't redefine them) and must match `docs/openapi.yaml`.
- Reach the backend through the Vite `/api` proxy. Don't add CORS to the backend.
- Follow the client's configured linter/formatter.

## Git

- One commit = one logical change.
- Commit messages say what changed and why (cite the rule from this file if relevant).
- Never commit `.env` or secrets.
