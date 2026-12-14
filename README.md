# CampusHub — Campus Resource Reservation System

CampusHub lets students find campus resources (study rooms, equipment, labs)
and reserve them in time slots without double-booking. It is a full-stack
TypeScript app: a React client, an Express + MongoDB API, and a test and CI
pipeline built over CS 5500 with AI coding agents steered by
[`AGENTS.md`](AGENTS.md).

> **Screencast (5 min):** https://drive.google.com/file/d/1J2BcaBP12kjjlFvRkzZZ4osj2_Qxwl9-/view?usp=sharing
>
> **Release:** `v1.0.0`

## Features

- Browse the resource catalog, filtered by type (ROOM / EQUIPMENT / LAB) and availability
- Reserve a time slot. Overlapping bookings are rejected with **409 Conflict**, including two requests that arrive at the same moment
- View and cancel your own active reservations
- JWT authentication. Students can only see and cancel their own bookings
- Input sanitization against NoSQL injection, parameter pollution and prototype pollution
- 116 Jest tests (100% coverage of services, controllers and middleware) + 4 Playwright BDD scenarios on Chromium, Firefox and WebKit
- GitHub Actions CI with dependency audit, security lint, unit/integration and E2E jobs, plus an AI "auto-heal" job that proposes fixes for failing tests

## Architecture

```mermaid
flowchart LR
  subgraph Client["React client (client/) — Vite :5173"]
    C["components/<br/>render only"] --> H["hooks/<br/>data + state"]
    H --> A["api/campushubApi.ts<br/>typed axios + Bearer token"]
  end

  A -- "/api via Vite proxy" --> MW

  subgraph API["Express API (src/) — :3000"]
    MW["middleware/<br/>securityHeaders · json 10kb · sanitizeRequest"] --> R["routes/<br/>URL → handler,<br/>requireAuth · owner checks · validateBody"]
    R --> CT["controllers/<br/>request / response"]
    CT --> S["services/<br/>business logic"]
    S --> M["models/<br/>Mongoose schemas"]
    CT -. "errors" .-> EH["middleware/errorHandler.ts<br/>{ code, message }"]
  end

  M --> DB[("MongoDB")]
  T["src/types/<br/>shared API types"] -.-> A
  T -.-> CT
```

**Rules the codebase follows** (enforced by [`AGENTS.md`](AGENTS.md), lint and tests):

| Layer | Responsibility | Never |
|---|---|---|
| `routes/` | Map URL + method to middleware and a controller | Contain logic |
| `controllers/` | Read the request, call a service, send the response | Touch the database, `try/catch` (errors go to `errorHandler`) |
| `services/` | Business logic; the **only** layer that talks to MongoDB | Use `req` / `res` |
| `middleware/` | Auth, sanitization, security headers, error responses | Query models directly (they call services) |
| `types/` | API types shared with the client | Import mongoose / express |
| `client/src/components` | Render UI, call hooks | Call the API directly |
| `client/src/hooks` | Fetch and mutate data through `client/src/api` | Redefine API types |

### API

Full spec: [`docs/openapi.yaml`](docs/openapi.yaml) (OpenAPI 3.0, validated).

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/v1/health` | public | Health check |
| GET | `/api/v1/resources?type=&isAvailable=` | public | Resource catalog |
| POST | `/api/v1/reservations` | Bearer JWT | Owner = token user. 409 on overlap |
| PATCH | `/api/v1/reservations/:id/cancel` | Bearer JWT + owner | 403 for someone else's booking |
| GET | `/api/v1/reservations/user/:userId` | Bearer JWT + self | 403 for another user |

## Project structure

```text
.
├── src/                    Express API (routes, controllers, services, models, middleware, types)
│   └── test/               Jest setup: shared in-memory MongoDB, auth helpers
├── client/                 React + Vite frontend
├── e2e/                    Playwright BDD suite
│   ├── scenarios/          Gherkin acceptance criteria (.feature)
│   └── support/            Test-only API server with seed data
├── scripts/                auto-heal (CI) and dev token tools
├── docs/                   OpenAPI spec, security audit, scan results, steering logs, prompt trajectory report
├── .github/workflows/      CI pipeline
├── AGENTS.md / CLAUDE.md   Rules for AI coding agents
└── playwright.config.ts, jest.config.ts, eslint.config.mjs
```

## Local setup

> **Docker and cloud deployment:** not part of this project. Lab 11
> (containerization and deployment) was optional and was skipped, so there is
> no `docker-compose.yml` and no production URL. The app runs locally with
> Node.js as described below.

### Prerequisites

- **Node.js 22** (matches CI) and npm
- **MongoDB**: a local `mongod` on `mongodb://localhost:27017`, or a free
  MongoDB Atlas cluster. Only needed to *run* the app; the test suites start
  their own in-memory database.

### 1. Install

```bash
git clone https://github.com/JanaHo26/5500-Lab.git
cd 5500-Lab
npm install
npm --prefix client install
```

### 2. Configure environment variables

```bash
cp .env-example .env
```

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `MONGODB_URI` | yes | `mongodb://localhost:27017/campushub` | Database connection string (Atlas URI also works) |
| `JWT_SECRET` | yes | 64 random characters | Signs and verifies access tokens. **Minimum 32 characters**: the server refuses to start without it |
| `PORT` | no | `3000` | API port (default 3000) |
| `NODE_ENV` | no | `development` | `npm run token` refuses to run when this is `production` |

Generate a `JWT_SECRET` and add it to `.env`:

```bash
echo "JWT_SECRET=$(node -e 'console.log(require("crypto").randomBytes(48).toString("base64url"))')" >> .env
```

`.env` is gitignored. Never commit it.

### 3. Sign in the client (development token)

There's no login screen yet. Mint a token for a user and give it to the
client (`client/.env.local` is gitignored too):

```bash
echo "VITE_API_TOKEN=$(npm run --silent token -- user-456)" > client/.env.local
```

The token is valid for 8 hours. Run the command again when it expires.

### 4. Run

In two terminals:

```bash
npm run dev                 # API on http://localhost:3000
npm --prefix client run dev # React app on http://localhost:5173
```

Health check: <http://localhost:3000/api/v1/health>

## Testing

| Command | What it runs |
|---|---|
| `npm test` | **Everything**: Jest, then Playwright |
| `npm run test:unit` | Jest: service unit tests + Supertest API integration tests + security regression tests |
| `npm run test:coverage` | Jest with coverage (threshold 80%; currently 100% lines on services, controllers, middleware) |
| `npm run test:e2e` | Playwright on Chromium, Firefox, WebKit (first time: `npx playwright install`) |
| `npm run test:e2e:ui` | Playwright UI mode, to watch the scenarios step by step |
| `npm run lint` | ESLint + `eslint-plugin-security`, zero warnings allowed |
| `npm run audit:ci` | `npm audit --audit-level=high` |

No database setup is needed for tests. Jest and Playwright each start an
in-memory MongoDB (`mongodb-memory-server`; the first run downloads it). The
E2E suite boots its own API on port 3100 and Vite on 5174, so it doesn't
clash with your dev servers.

## CI/CD

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to
`main` and every PR into `main`:

1. **Lint and test**: `npm audit --audit-level=high` (backend + client), ESLint security scan, Jest
2. **E2E (Playwright)**: all scenarios on Chromium, Firefox and WebKit
3. **Auto-heal failing tests** (PRs only, when Jest fails): sends the failure
   log and diff to an AI model (Google Gemini via the `AI_API_KEY` repo secret),
   applies a patch to `src/` only (never tests), re-runs Jest, and opens a fix
   PR for human review. Example: PR #2, with its Audit Log.

## Security

Summary of [`docs/security-audit.md`](docs/security-audit.md):

- JWT (HS256 only, issuer and audience checked, expiry) on every user-data route; ownership checks against IDOR
- The owner of a booking always comes from the token, never from the request body
- Requests with `$`/`.`/`__proto__` keys, repeated query params, unknown body fields or oversized bodies (>10 kb) are rejected
- Security headers, no `X-Powered-By`, generic 500s with no leaked internals
- Dependencies: 0 high / 0 critical advisories, enforced in CI ([scan results](docs/security-scan-results.md))

## Documentation

| Document | Contents |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Rules for AI agents working in this repo (`CLAUDE.md` imports it) |
| [`docs/prompt-trajectory-report.md`](docs/prompt-trajectory-report.md) | How the agent rules evolved and how the agent was steered (Lab 12) |
| [`docs/openapi.yaml`](docs/openapi.yaml) | API contract |
| [`docs/security-audit.md`](docs/security-audit.md) | Threat model, findings, remediation (Lab 10) |
| [`docs/security-scan-results.md`](docs/security-scan-results.md) | `npm audit` / ESLint / attack-probe results |
| [`docs/lab4-steering-log.md`](docs/lab4-steering-log.md) | Agent failure incidents and corrections from Lab 4 |
| [`e2e/scenarios/reservation.feature`](e2e/scenarios/reservation.feature) | BDD acceptance criteria |

## Known limitations

- No real login flow. Tokens come from `npm run token` (development only).
- Not containerized or deployed (Lab 11 skipped).
- No rate limiting or token revocation yet. See "Residual risks" in the security audit.
