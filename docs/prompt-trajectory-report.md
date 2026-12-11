# Prompt Trajectory Report — CampusHub (CS 5500, Labs 1–12)

How the agent context files steered development of CampusHub over the semester, where the agent went wrong, and how it was corrected. Sources: the git history of `AGENTS.md` (`git log --follow -- AGENTS.md`),
[`docs/lab4-steering-log.md`](lab4-steering-log.md), PR #2's Audit Log, and the security audit.

**Setup:** `AGENTS.md` is the single rules file. `CLAUDE.md` contains only `@AGENTS.md`, so Claude and other agents (Cursor etc.) read the same rules.
`.ignore` and `.claude/settings.json` block the agent from reading `node_modules`, lockfiles, build output, logs and `.env`.

---

## 1. Context Rules Evolution

### Size over the semester

| Commit | Date | Lab | Lines | Words | Change |
|--------|------|-----|-------|-------|--------|
| `84c8509` | 2026-09-21 | 1 | 40 | 338 | Initial rules: stack, 3-tier architecture, coding standards, git |
| `99d0642` | 2026-10-26 | 5 | 52 | 452 | + Frontend section (React/Vite, hooks, typed API) |
| `98a9eec` | 2026-11-02 | 6 | 43 | 281 | **Pruned** wordy prose; added `.ignore`, deny rules, `CLAUDE.md` import |
| `c7a097f` | 2026-11-02 | 6 | 45 | 361 | + `AppError`, no try/catch in controllers, shared `src/types` |
| `416616e` | 2026-11-09 | 7 | 54 | 498 | + Testing section, adversarial-test rule |
| `b646823` | 2026-11-16 | 8 | 61 | 642 | + CI / auto-heal rules |
| `aae122b` | 2026-11-23 | 9 | 69 | 791 | + E2E / BDD rules |
| `ebf8069` | 2026-11-30 | 10 | 81 | 977 | + Security rules |
| this release | 2026-12-09 | 12 | 82 | 1083 | Fixed stale rules found in the final audit, + Jest/MongoDB lesson |

The file roughly tripled in size, but not steadily. In Lab 6 it was cut: the Lab 1 version was written like an essay ("Basically:routes just route, controllers just handle, services do the actual work"), and every sentence costs context on every request. After that, every rule added had to be a one-line, checkable statement.

### Initial vs. final

| Area | Lab 1 | Final |
|------|-------|-------|
| Architecture | 3 folders described in prose | 8 folders, each with an explicit *never* (e.g. controllers: no DB, no try/catch; middleware: may call services, never models) |
| Errors | "Use try/catch in controllers or route errors to a centralized error handler" (left the choice to the agent) | One answer: throw `AppError` subclasses; `errorHandler.ts` is the only place errors become responses |
| Types | "Explicit types, never `any`" | Same, plus `src/types/` is the single source of truth shared with the client |
| Testing | *(none)* | Where tests live, in-memory DB only, 80% coverage, **adversarial cases required**, **fix the code, not the test** |
| CI | *(none)* | Audit, lint, unit, E2E jobs; auto-heal PRs never merged unreviewed |
| E2E | *(none)* | Gherkin first, user-facing locators only, no sleeps |
| Security | "Never commit `.env`" | Identity only from the verified JWT, owner checks, body allowlists, no shell interpolation, no lowering audit levels, every fix gets a regression test |

### Rule additions that were needed to stop failure loops

Each rule below exists because the agent did the opposite at least once.

| Rule (final `AGENTS.md`) | Failure it prevents | Where it came from |
|---|---|---|
| "Don't write only happy-path tests… exact boundaries (to the millisecond), not-found ids, and **concurrent calls**" | **Happy-path bias**: agents write tests that their own code passes. | Lab 7. The concurrency test this rule demands found a real double-booking race (§2.1). |
| "A failing test that exposes a real bug means **fixing the code, not loosening the test**" | An agent turning a red test green by weakening the assertion. | Lab 7/8. The auto-heal runner also enforces it in code: model edits to test files are rejected. |
| "`src/app.ts` only listens and connects when run directly" | Tests hanging or touching the real database because importing `app` started a server. | Lab 7, the first thing that broke when Supertest imported the app. |
| "Keep `runtimeAdapters: { os }`… shorten `serverSelectionTimeoutMS` to see the real error before changing anything else" | Guessing at causes while every symptom looks like the same timeout. | Lab 7, the longest failure loop of the semester (§2.2). |
| "Locators must be user-facing… If a test can't find an element that way, **fix the UI's semantics** instead of reaching for a brittle selector" | Agents reaching for CSS classes or `nth-child`, producing tests that break on any restyle. | Lab 9. Every resource card had an identical "Book" button; instead of picking one by position, each got an `aria-label` like "Book Study Room 302". |
| "Never use fixed sleeps" | Flaky E2E tests "fixed" by adding `waitForTimeout`. | Lab 9 |
| "Only suppress a real false positive, on that one line, with `-- <reason>`" and "Don't lower the [audit] level to get a build through" | Agents silencing the tool instead of fixing the finding. | Lab 10 (6 security-lint warnings triaged one by one) |
| "The user id comes **only** from `req.user`" | The agent copying the existing pattern of trusting `body.userId`. | Lab 10 (IDOR / spoofing findings V1–V3) |
| "Controllers: No try/catch" + `AppError` | Every new endpoint invented its own error format and status codes. | Lab 6 refactor |
| "If a request conflicts with these rules, ask me first" | The agent silently "improving" the rules. | Lab 1. The agent added a "Human Oversight" section nobody asked for; it was removed and the scope limited to the four required categories. |

### Rules that went stale (found in the final audit)

Rules drift when the code changes and the file doesn't. The Lab 12 audit found three wrong statements in `AGENTS.md`:

- "`setup.ts` gives every test file its own `mongodb-memory-server`". This changed in Lab 7 to one shared server with a database per file.
- The CI section listed only lint and test, missing the audit and E2E jobs.
- Coverage was described for services and controllers only; middleware is now covered too.

An agent reading the stale testing rule would have "restored" the per-file setup that timed out on a MacBook Air. All three are fixed in this release. **Lesson:** an `AGENTS.md` change belongs in the *same commit* as the code change it describes.

---

## 2. Steering Efficiency Analysis

### 2.1 Reservation conflict (double-booking) logic — Labs 4 → 7 → 8

**Initial prompt effectiveness: medium.** The Lab 4 prompt asked for `PATCH /reservations/:id/cancel` and a narrower overlap check (cancelled bookings shouldn't block a slot). The agent delivered both, but only within
the literal scope of the request.

**Failures and loops:**

1. **Narrow scope.** The agent added an ObjectId check to the new cancel
   endpoint but left the identical bug in `POST /reservations`, where
   `resourceId: "abc"` still caused a Mongoose `CastError` and a **500**.
2. **Testing a stale server, 3 times.** The agent's curl tests hit a
   `ts-node` server started before its edits. `?isAvailable=yes` "passed"
   with 200, and `/cancel` "passed" with 404, which was actually Express's
   HTML 404 for a route that didn't exist yet. False confidence three times
   in a row.
3. **A known risk deferred.** The agent itself noted the overlap check was
   *check-then-write* (not atomic) and that two simultaneous requests could
   both succeed. Out of scope for Lab 4, so it was logged and left.

**Corrections, with no code written by hand:**

- *Specify the behaviour, not the code:* "POST should return 400
  VALIDATION_ERROR when resourceId is not a valid id, because it's bad input from the client. Please fix it in the service the same way." The agent produced the `Types.ObjectId.isValid` guard.
- *Control the environment and the evidence:* "I restarted the server again, now it has your changes… use my reservation `6ad6df…` to test cancel, then
  POST the same slot again to check it's free." From then on the agent compared the server start time with the file save time and **refused to commit until tests passed on a fresh server**.
- *Lab 7: ask for adversarial tests instead of trusting the code.* Asking
  for concurrent-booking tests turned the deferred Lab 4 note into a failing
  test: 5 simultaneous POSTs → 2 bookings. The fix (insert, then re-check and
  back out on conflict) was accepted only after a test that forces the
  race-loss path, so coverage didn't depend on timing.
- *Lab 8: prove the safety net works.* The same overlap check was
  deliberately broken on a branch (`!` added). CI failed and the auto-heal
  agent opened PR #2 removing exactly that `!`. The human review is recorded
  in its Audit Log.

**Efficiency:** two corrective prompts in Lab 4 (quoted above), plus three
wasted test cycles on the stale server. Structural fixes
(in-process Supertest tests, then CI) removed the stale-server problem
permanently instead of relying on remembering to restart. The atomicity bug
took **three labs** to close: found in Lab 4, proven and fixed in Lab 7,
guarded by CI in Lab 8.

### 2.2 Test infrastructure: Jest + in-memory MongoDB on a real laptop — Lab 7

**Initial prompt effectiveness: high in the agent's sandbox, low in reality.**
The agent built the Jest/Supertest/`mongodb-memory-server` setup and 61
tests, all passing at 100% coverage. But its sandbox couldn't download
MongoDB, so it verified against a MongoDB-compatible substitute (FerretDB).
On the student's MacBook **all 61 tests failed** with
`Exceeded timeout of 30000 ms for a hook`.

**The failure loop: three confident wrong fixes**

| Round | Agent's hypothesis | Change shipped | Result on the Mac |
|---|---|---|---|
| 1 | First-run MongoDB download too slow | Pre-download command | MongoDB started fine alone… |
| 2 | 5 test files starting 5 servers in parallel | Shared `globalSetup` server | Still timing out (now in `mongoose.connect`) |
| 3 | Node 18 lacks global `crypto` (inferred from an old comment in `app.ts`) | `crypto` polyfill in test setup | `node -v` → **v22**. Hypothesis wrong. |
| 4 | *Stop guessing; make the error visible* | `serverSelectionTimeoutMS: 5000` | Real error in 5 s: **`Missing required sub-document 'driver' in the client metadata document`** |
| 5 | MongoDB driver 7.6 loads `os` via dynamic `import()`, which fails silently inside Jest's VM, so the handshake metadata is empty and MongoDB 8 rejects it (a known upstream issue, reproduced in Jest) | `runtimeAdapters: { os }` | **61/61 passed in 3.3 s** |

**How the human corrected the agent, without writing code:**

- *Challenging confidence:* ("Are you sure that's the
  problem?"). This forced the agent to separate evidence from inference and admit round 2 rested on an untested assumption.
- *Asking for verification instead of another fix:*("Shouldn't you check whether my files are even
  right?"). The agent produced a `shasum` command, compared 18 file hashes and the package versions against its own, and ruled out the human side
  completely. That narrowed the search to the environment.
- *Frustration as a signal:* ("I'm really getting angry").
  This came right before round 4, when the strategy changed from "fix the next guess" to "make the system report its own error". The fix that followed was the first one backed by a reproduced failure.

**Efficiency:** five rounds over about 25 minutes of back-and-forth (first failing run 21:21, all green 21:43), and the first three rounds were guesses. A five-second timeout found the answer immediately; it should have been the *first* move. That lesson is now a rule
in `AGENTS.md`, so the next agent starts there.

### Also notable

- **Lab 8: outdated instructions.** The lab's recommended AI provider
  (GitHub Models) had been retired in July 2026. The agent checked the current docs before building on it and switched to an OpenAI-compatible Gemini endpoint, so changing providers is one repo variable.
- **Lab 9: proving tests can fail.** After the Playwright suite passed, the Lab 8 bug was put back temporarily. Two scenarios failed immediately, evidence that the green run meant something.
- **Lab 12: a dependency went critical with no code change.** Two critical MongoDB-driver advisories were published a week after Lab 10.
  The test-only `mongodb-memory-server@11` bundled the vulnerable driver, so
  the CI audit gate would have blocked the next push. It was upgraded to v12
  (see `security-scan-results.md` §5).
- **Lab 12: the agent's own violation.** The final audit found that the
  Lab 10 auth middleware queried the `Reservation` model directly, breaking the "only services talk to the database" rule the agent itself had been enforcing. It was moved to `getReservationOwnerId` in the service, and the rule now names middleware explicitly. Even with good rules, every agent change needs an independent review.

---

## 3. Agentic SDLC Reflection

When I first saw the name of this course, I thought it would be about writing a lot of code. I also knew that AI can save a lot of time. Before this class, I already relied on AI to help me write and debug code. But at the start of the semester, I didn't even know what AGENTS.md was, and I didn't expect to learn so much in a class where AI does most of the typing.

Still, AI sometimes writes code its own way. In Lab 1, it even added a section to the rules that I never asked for. AGENTS.md changed that, because it made me the one who controls the rules. I learned to say clearly what the agent should do and what it should never do, one short rule at a time.

I also learned that what AI writes is not always correct, so everything still needs to be verified. This was one of my biggest lessons. In Lab 4 I ran into a lot of problems, like tests that "passed" only because the server was still running old code. In Lab 7 the agent gave me three different "fixes" before finding the real cause. My way of handling this was to check again and again, review every change, and keep talking back and forth with the agent.

Finally, I learned to build systems that catch mistakes: tests for edge cases, CI that runs on every push, and security checks. Honestly, I trust AI more than myself to find bugs, but these systems make bugs much easier to find, and even the final audit still caught a mistake from Lab 10.

My job changed from producing code to deciding what correct means and proving the code meets it. The agent types faster than I ever will, but it can't take responsibility for whether the system is right. That part is still mine.