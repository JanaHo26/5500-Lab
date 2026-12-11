# Security Scan Results — CampusHub (Lab 10)

Scans run on 2026-11-30 against the backend (repo root) and the React client
(`client/`), Node v22.23.4. The full audit and remediation write-up is in
[security-audit.md](security-audit.md).

## Summary

| Scan | Before | After |
|---|---|---|
| `npm audit` (backend) | **1 critical, 2 high**, 20 moderate | **0 critical, 0 high**, 18 moderate (dev-only, see below) |
| `npm audit` (client) | 0 | 0 |
| `npm audit --audit-level=high` (CI gate) | fails | **passes** (exit 0, backend and client) |
| `eslint-plugin-security` (`npm run lint`, `--max-warnings 0`) | 6 warnings | **0 errors, 0 warnings** |
| Attack probe against the running API (13 requests) | 4 succeeded, 4 crashed with 500 | **all 13 rejected** with 400/401/413 |
| `npm test` (Jest + Supertest) | 61 passed | **116 passed**, 100% statements/lines on services, controllers, middleware |
| `npm run test:e2e` (Playwright, Chrome) | 4 passed | **4 passed** |

CI (`.github/workflows/ci.yml`) now runs `npm audit --audit-level=high` for
the backend and the client, plus the ESLint security scan, on every push and
PR, so a new high-severity advisory or security lint warning fails the build.

## 1. Dependency scan (`npm audit`)

### High and critical findings (before) and fix

| Package | Severity | Advisory | Fixed in |
|---|---|---|---|
| `cross-spawn` 7.0.0–7.0.6 | critical | Command injection on Windows when spawning batch files ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)) | 7.1.2 |
| `mongoose` 9.0.0–9.11.3 | high | Connection-level `sanitizeFilter` not applied; discriminator keys bypass casting; prototype pollution via `Schema.prototype.virtual()` ([GHSA-gg4r-jv3p-qx3c](https://github.com/advisories/GHSA-gg4r-jv3p-qx3c), [GHSA-wr5m-5jph-8m96](https://github.com/advisories/GHSA-wr5m-5jph-8m96), [GHSA-6972-9mcm-vhwj](https://github.com/advisories/GHSA-6972-9mcm-vhwj)) | 9.13.1 |
| `body-parser` 2.0.0–2.3.0 (via Express) | high | DoS via trailing bytes after a compressed body ([GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828)) | 2.4.0 |

Remediation: `npm audit fix` (no breaking changes). `package.json` now
requires `mongoose@^9.13.1` so a fresh install can't resolve a vulnerable
version.

### Remaining moderate findings (accepted)

All 18 remaining advisories come from one chain inside the **Jest test
runner** (`jest` → `@jest/core` / `@jest/reporters` → `test-exclude` →
`glob` → `minimatch`: ReDoS-style issues in glob pattern matching). They are
`devDependencies`. They never ship in the production build, and they only
process glob patterns from our own `jest.config.ts`, not user input. npm's
only offered fix is `npm audit fix --force`, which *downgrades* Jest to
30.4.2 (a breaking change). Accepted until Jest ships a patched release; the
CI gate is set to `high` so these don't block builds, and any new high or
critical advisory will.

<details><summary>Raw <code>npm audit</code> output — after (backend)</summary>

```text
# npm audit report

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
    jest-cli  >=30.5.0
    Depends on vulnerable versions of @jest/core
    Depends on vulnerable versions of jest-config
    node_modules/jest-cli
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies
      babel-jest  >=30.5.0
      Depends on vulnerable versions of @jest/transform
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/babel-jest

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch

18 moderate severity vulnerabilities

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```
</details>

<details><summary>Raw <code>npm audit</code> output — before (backend)</summary>

```text
# npm audit report

body-parser  2.0.0 - 2.3.0
Severity: high
body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body - https://github.com/advisories/GHSA-27r3-jxmh-p828
fix available via `npm audit fix`
node_modules/body-parser

cross-spawn  7.0.0 - 7.0.6
Severity: critical
cross-spawn: Command injection on Windows when spawning batch files - https://github.com/advisories/GHSA-ghv9-86vm-4v8m
fix available via `npm audit fix`
node_modules/cross-spawn

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
    jest-cli  >=30.5.0
    Depends on vulnerable versions of @jest/core
    Depends on vulnerable versions of jest-config
    node_modules/jest-cli
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies
      babel-jest  >=30.5.0
      Depends on vulnerable versions of @jest/transform
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/babel-jest

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install jest@30.4.2, which is a breaking change
node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch
  @eslint/config-array  0.23.0 - 0.23.5
  Depends on vulnerable versions of minimatch
  node_modules/@eslint/config-array
  eslint  10.0.0-alpha.0 - 10.14.0
  Depends on vulnerable versions of minimatch
  node_modules/eslint

mongoose  9.0.0 - 9.11.3
Severity: high
Mongoose: Connection-level sanitizeFilter not applied - https://github.com/advisories/GHSA-gg4r-jv3p-qx3c
Mongoose: Discriminator key values matching inherited properties (e.g. __t: 'constructor') bypass schema casting and can poison collections - https://github.com/advisories/GHSA-wr5m-5jph-8m96
Mongoose walks into inherited properties when hydrating, setting, and merging, allowing overwrites of built-in functions (denial of service) and shared schema state - https://github.com/advisories/GHSA-8332-j7wj-wjw4
Mongoose: Prototype pollution via Schema.prototype.virtual() - https://github.com/advisories/GHSA-6972-9mcm-vhwj
fix available via `npm audit fix`
node_modules/mongoose

23 vulnerabilities (20 moderate, 2 high, 1 critical)

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```
</details>

Client:

```text
$ cd client && npm audit
found 0 vulnerabilities
```

## 2. Static analysis (`eslint-plugin-security` 4.2.1)

Enabled with `pluginSecurity.configs.recommended` in `eslint.config.mjs`;
`npm run lint` uses `--max-warnings 0`, so any security warning fails lint
and CI.

### Before

```text

scripts/auto-heal.ts
   80:59  warning  Found existsSync from package "fs" with non literal argument at index 0     security/detect-non-literal-fs-filename
   84:64  warning  Found existsSync from package "fs" with non literal argument at index 0     security/detect-non-literal-fs-filename
   95:30  warning  Found readFileSync from package "fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  174:5   warning  Found writeFileSync from package "fs" with non literal argument at index 0  security/detect-non-literal-fs-filename
  229:13  warning  Found readFileSync from package "fs" with non literal argument at index 0   security/detect-non-literal-fs-filename

src/services/__tests__/reservation.service.test.ts
  257:14  warning  Generic Object Injection Sink  security/detect-object-injection

✖ 6 problems (0 errors, 6 warnings)
```

### Triage

| Finding | Verdict | Action |
|---|---|---|
| `scripts/auto-heal.ts` — `existsSync`/`readFileSync`/`writeFileSync` with non-literal paths (5×) | Paths come from `git diff` output, a `src/**/*.ts` regex, or the workflow's `LOG_PATH`. `writeFileSync` only writes files on the editable allowlist, which blocks path traversal from the AI model's reply. | Kept, each line annotated with the reason (`eslint-disable-next-line … -- <reason>`) |
| `src/services/__tests__/reservation.service.test.ts` — object injection sink | False positive: `field` is a fixed literal from `it.each(["resourceId", "userId"])`. | Annotated |
| *Not flagged by the plugin, found in review:* `scripts/auto-heal.ts` built `git diff origin/${BASE_REF}…` and `git diff -- ${files}` as shell strings (`execSync`) | Real command-injection risk (CWE-78) if a branch or file name contains shell characters. | **Fixed:** git now runs via `execFileSync("git", [...args])`, with no shell. |

### After

```text
$ npm run lint
> eslint src scripts e2e playwright.config.ts --max-warnings 0

(no output: 0 errors, 0 warnings)
```

## 3. Attack probe against the running API

The same 13 requests replayed against the app before and after remediation
(no token unless stated). They are now permanent regression tests in
`src/routes/__tests__/security.routes.test.ts`.

| # | Attack | Before | After |
|---|---|---|---|
| A1 | Book with no authentication at all | 201 | 401 |
| A2 | List another user's reservations (IDOR read) | 200 + data | 401 / 403 with a token |
| A3 | Cancel another user's reservation (IDOR write) | 200, cancelled | 401 / 403 with a token |
| A4 | Book on behalf of another user (`userId` in body) | 201 | 401 / 403 with a token |
| I1 | `userId: {"$ne": null}` in body | 500 (CastError) | 400 |
| I2 | `resourceId: {"$gt": ""}` in body | 400 | 400 (blocked earlier, at the middleware) |
| I3 | `startTime: {"$gt": ""}` in body | 400 | 400 (blocked earlier) |
| I4 | `?type[$ne]=X` | 200, key silently ignored | 400 |
| P1 | `?type=ROOM&type=LAB` (parameter pollution) | **500** (`type.trim is not a function`) | 400 |
| P2 | `?isAvailable=true&isAvailable=false` | 400 | 400 |
| E1 | Malformed JSON body | **500** | 400 |
| E2 | 200 KB JSON body | **500** | 413 |
| H1 | `X-Powered-By` header | `Express` | absent |

<details><summary>Raw probe output — after</summary>

```text
A1 alice books (no auth at all)                            401 {"code":"UNAUTHORIZED","message":"Missing or malformed Authorization header."}
A2 mallory lists alice's reservations (IDOR read)          401 {"code":"UNAUTHORIZED","message":"Missing or malformed Authorization header."}
A3 mallory cancels alice's reservation (IDOR write)        401 {"code":"UNAUTHORIZED","message":"Missing or malformed Authorization header."}
A4 mallory books AS alice (spoofed userId in body)         401 {"code":"UNAUTHORIZED","message":"Missing or malformed Authorization header."}
I1 userId: {$ne:null} operator in body                     400 {"code":"VALIDATION_ERROR","message":"Request contains a disallowed key: \"$ne\"."}
I2 resourceId: {$gt:''} operator in body                   400 {"code":"VALIDATION_ERROR","message":"Request contains a disallowed key: \"$gt\"."}
I3 startTime: {$gt:''} operator in body                    400 {"code":"VALIDATION_ERROR","message":"Request contains a disallowed key: \"$gt\"."}
I4 ?type[$ne]=X query operator                             400 {"code":"VALIDATION_ERROR","message":"Request contains a disallowed key: \"type[$ne]\"."}
P1 ?type=ROOM&type=LAB parameter pollution                 400 {"code":"VALIDATION_ERROR","message":"Query parameter \"type\" must be given once."}
P2 ?isAvailable=true&isAvailable=false                     400 {"code":"VALIDATION_ERROR","message":"Query parameter \"isAvailable\" must be given once."}
E1 malformed JSON body                                     400 {"code":"BAD_REQUEST","message":"Request body is not valid JSON."}
E2 200kb JSON body                                         413 {"code":"PAYLOAD_TOO_LARGE","message":"Request body is too large."}
H1 x-powered-by header:                                    undefined
```
</details>

## 4. Test suites after the patches

```text
$ npm test -- --coverage
Tests:       116 passed, 116 total
All files    | 100 % Stmts | 98.7 % Branch | 100 % Funcs | 100 % Lines
  (services, controllers, middleware)

$ npm run test:e2e
4 passed  (Chrome; Firefox and WebKit run the same specs locally)
```

## 5. Re-scan for the v1.0.0 release (2026-12-09)

`npm audit --audit-level=high` **failed** again, nine days after the Lab 10
fix. Two new critical advisories had been published for the MongoDB Node.js
driver below 7.8.0:

- [GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c): SRV validation can redirect database traffic outside the expected domain
- [GHSA-77w5-j825-v4qm](https://github.com/advisories/GHSA-77w5-j825-v4qm): a timeout can expose other users' database replies

The production driver (`mongoose` → `mongodb@7.9.1`) was **not** affected.
The vulnerable copy was `mongodb@7.5.0`, bundled by the dev-only
`mongodb-memory-server@11` used to run the tests.

**Fix:** `mongodb-memory-server` 11.3.0 → **12.0.0**. It's a major version,
but the API we use (`MongoMemoryServer.create`, `getUri`, `stop`) is
unchanged, and it requires Node ≥ 20.19 (we use 22). Both now share
`mongodb@7.9.1`. The default test MongoDB binary moves to 8.3.16, so the first
test run downloads it once.

```text
$ npm audit --audit-level=high      # after
18 moderate severity vulnerabilities   (same dev-only Jest chain as above)
exit 0

$ npm run test:unit
Tests: 116 passed, 116 total
```

This is exactly what the CI audit gate is for: a dependency that was clean
when the code was written became critical with no code change. The next push
would have failed CI until it was fixed.
