# Testing and Reliability

This document captures how automated tests are executed in this repository, the **seen-to-fail** audit rules, the vacuous-assertion findings and fixes verified against deliberate mutations, and the survivor triage log.

---

## 1. Test Inventory & Execution

There are **75** test files in the repository:

| Suite | Count | Runner / Command | Status |
| --- | ---: | --- | --- |
| `api/**/*.test.ts` | 31 | `npm run test:unit` (`node scripts/run-node-tests.mjs` -> `tsx --test`) | Executed |
| `apps/web/src/**/*.test.ts` | 28 | `npm run test:unit` **and** `npm run test:web` (`tsx --test "src/**/*.test.ts"`) | Executed **twice** in `npm run test` |
| `apps/web/src/**/*.test.tsx` | 16 | None (`scripts/run-node-tests.mjs` and `apps/web/package.json` filter strictly to `.test.ts`) | **Unrun (Shape 5 gap)** |

### Unrun `*.test.tsx` Suite (Shape 5 — Delivery / Execution Gap)

Although `vitest`, `jsdom`, `@testing-library/react`, and `@testing-library/jest-dom` are installed in root `devDependencies`, there is no `vitest.config.*` and no script invoking Vitest. Running `npx vitest run apps/web/src/tests/App.test.tsx` fails immediately with:

```text
Failed to resolve import "@/app/App" from "apps/web/src/tests/App.test.tsx".
```

The 16 unexecuted files are:

- `apps/web/src/app/NavbarToast.test.tsx`
- `apps/web/src/app/dynamicNotch.test.tsx`
- `apps/web/src/components/library/LibrarySearch.test.tsx`
- `apps/web/src/components/movies/GuestSignInCard.test.tsx`
- `apps/web/src/components/movies/MovieCard.test.tsx`
- `apps/web/src/components/movies/MovieInlineBooklet.test.tsx`
- `apps/web/src/components/movies/MovieSectionBody.test.tsx`
- `apps/web/src/components/movies/MovieWallFilters.test.tsx`
- `apps/web/src/components/movies/SettingsControls.test.tsx`
- `apps/web/src/components/ui/FrameEffect.test.tsx`
- `apps/web/src/components/ui/Toast.test.tsx`
- `apps/web/src/hooks/ui/useSwipeToDismiss.test.tsx`
- `apps/web/src/hooks/useSyncedScope.test.tsx`
- `apps/web/src/hooks/useTVFocusManagement.test.tsx`
- `apps/web/src/tests/App.test.tsx`
- `apps/web/src/tests/ResilientImage.test.tsx`

---

## 2. The Seen-to-Fail Rule

A test is worth having only once it has been **seen to fail** against a deliberate break in the actual code the runner executes.

### Recognizable Vacuous Shapes

1. **Needle in the haystack's own prose** — substring assertions satisfied by static boilerplate instead of rendered values.
2. **Fixture cannot reach the branch** — an earlier guard handles the input so the target branch never executes.
3. **Only one side of a rule is exercised** — fixtures agree with both arms of a condition (e.g., `&&` vs `||`, or overlapping branch priority).
4. **Crash standing in for a failure** — suite dies before recording an outcome.
5. **Mutation delivered to nothing** — broken code is never imported/executed by the runner (wrong file, stale build, or excluded glob).

Because this workspace has no `.git` directory, every manual mutation run must back up the original file contents in memory, restore them inside a `finally` block, and verify byte-for-byte equality after restoration.

---

## 3. Vacuous-Assertion Audit & Survivor Triage Log

All 17 suspect assertions below were first verified **GREEN** (survived) against a deliberate mutation in the real source file, then strengthened and re-verified **RED** against the same mutation before restoring the source byte-for-byte. One additional test (**M18**) was added for an untested branch-order divergence and verified **RED** before restore.

| ID | Test File & Case | Shape | Deliberate Mutation | Before | After | Triage / Fix |
| --- | --- | --- | --- | --- | --- | --- |
| M1 | `apps/web/src/utils/random.test.ts` — `randomBool` | 3 (tautology `has(true) \|\| has(false)`) | Force `randomBool: () => false` in `apps/web/src/utils/core.ts` | GREEN | RED | Real gap — mock opposing crypto values (`0.25`, `0.75`) and assert both `false` and `true` |
| M2 | `apps/web/src/utils/core.test.ts` — `randomBool` | 3 (duplicate tautology) | Force `randomBool: () => true` in `apps/web/src/utils/core.ts` | GREEN | RED | Real gap — same deterministic fix as M1 |
| M3 | `api/health.test.ts` — deep GET default deps | 3 (disjunctive `200 \|\| 503`) | Change deep-failure status `503` -> `200` in `api/health.ts` | GREEN | RED | Real gap — unset `DATABASE_URL` in `try/finally` and assert exact `503` + payload |
| M4 | `api/omdb.test.ts` — default export wrapper | 3 (disjunctive `200 \|\| 500 \|\| 502`) | Stub default export to return `502` in `api/omdb.ts` | GREEN | RED | Real gap — mock `globalThis.fetch` and assert exact `200`, `X-Cache: MISS`, JSON body |
| M5 | `api/tvmaze.test.ts` — default export wrapper | 3 (disjunctive `200 \|\| 500`) + order coupling | Stub default export to return `500` in `api/tvmaze.ts` | GREEN | RED | Real gap — mock `globalThis.fetch` on fresh id `987654`, assert `200`, `X-Cache: MISS`, body |
| M6 | `apps/web/src/services/posterCache.test.ts` — `cacheWatchlistPosters` | 4 / placeholder `assert.ok(true)` | Drop `warmServiceWorkerMedia(uniqueUrls)` in `posterCache.ts` | GREEN | RED | Real gap — assert no fetch/message for `[]`, exact deduplicated `CACHE_URLS` for movies (including custom override & cat fallback) |
| M7 | `api/_lib/agentSecurityStore.test.ts` — `recordAgentAudit` | 0 assertions | Drop `INSERT INTO agent_audit_events` (early `return`) | GREEN | RED | Real gap — mock `pg.Pool.prototype.connect` and assert `INSERT` SQL + `[uuid, requestId, actor, operation, outcome]` |
| M8 | `api/_lib/agentOpenApi.test.ts` — `info.description` | 1 / shape-only `typeof === "string"` | Set `description: ""` in `api/_lib/agentOpenApi.ts` | GREEN | RED | Real gap — assert exact `info.description` string |
| M9 | `api/_lib/stateScopes/interactive.test.ts` — `matchmaker` swipe/undo | 2 (`undo` passed stale `game`, only checked `.ok`) | Return unchanged `game` on `swipe` | GREEN | RED | Real gap — assert `aaronLikes` / `aaronSwipeOrder` after swipe, pass `swipedGame` into `undo`, assert cleared |
| M10 | `api/_lib/stateScopes/interactive.test.ts` — `pins` `set_pin` | 3 (only checked `.ok`) | Store plaintext `pin` instead of `hashPin(pin)` | GREEN | RED | Real gap — assert hash !== `"1234"`, `verifyStoredPin("1234", hash) === true`, and `"9999"` fails |
| M11 | `apps/web/src/services/logger.test.ts` — `initWebVitalsObservability` | 0 assertions | Disable `PerformanceObserver` guard (`if (false && ...)`) | GREEN | RED | Real gap — mock `window`/`document`/`PerformanceObserver` on fresh `FrontendLogger` and assert `paint` + `largest-contentful-paint` registration |
| M12 | `apps/web/src/components/ui/uiUtils.test.ts` — blocked banner content | 1 (truthy / substring checks) | Replace `recommendedAction` with `"x"` in `uiUtils.ts` | GREEN | RED | Real gap — assert exact `recommendedAction`, `debugHints`, `occurredAt` time pattern, and `copyPayload` header/problem/fix |
| M13 | `api/omdb.test.ts` — missing `OMDB_API_KEY` | 1 (prefix substring `.includes`) | Change message suffix in `api/omdb.ts` | GREEN | RED | Real gap — assert exact `data.error` and `data.code === "omdb_config"` |
| M14 | `api/diagnostics.test.ts` — metric POST payload | shape-only `typeof data.id === "string"` | Hardcode `logId = "not-a-valid-id"` in `api/diagnostics.ts` | GREEN | RED | Real gap — assert `/^diag_\d+_[0-9a-f]{8}$/` and exact `runtime.nodeVersion` / `platform` |
| M15 | `api/session.test.ts` — default GET without cookie | shape-only `Array.isArray` | Hardcode `pinProtectedUsers: ["WRONG_USER"]` | GREEN | RED | Real gap — unset `DATABASE_URL` in `try/finally` and assert exact `[]` and `["Aaron", "Electra"]` |
| M16 | `api/_lib/stateEngine.test.ts` — degraded fallback data | shape-only `Array.isArray` / `typeof string` | Return `data: ["BOGUS_ENTRY"]` in `stateEngine.ts` | GREEN | RED | Real gap — assert exact `buildFallbackScopeData("movies").clientData` and `.version` |
| M17 | `apps/web/src/services/logger.test.ts` — `sendDiagnosticReport` | shape-only `typeof sentToEndpoint === "boolean"` | Always return `{ ok: false, sentToEndpoint: false }` on 200 | GREEN | RED | Real gap — mock `fetch` for HTTP 200, HTTP 500, and network error with exact `deepStrictEqual` checks |
| M18 | `apps/web/src/components/ui/uiUtils.test.ts` — overlapping network + DB label | 3 (untested branch priority) | Swap `databaseFailurePattern` and `isNetworkLabel` order in `classifySyncBannerCopyIssue` | — | RED | Real gap — added fixture matching both patterns asserting UI shows `"Offline"` while `copyPayload` reports Neon failure |

Additional targeted assertion tightening completed alongside the mutations above:

- `apps/web/src/utils/core.test.ts`: replaced bare truthiness checks (`assert.ok(errors.*)`) in `validateMemory`, `validatePlace`, and `CommonRules` limit tests with exact error strings.
- `api/_lib/stateScopes/interactive.test.ts`: replaced `json.length > 0` and `.includes(...)` serialization checks with `assert.deepEqual(JSON.parse(...), expected)`, and asserted exact `record_daily` spin entry fields and date pattern.

### Remaining Triaged Survivors / Out-of-Scope Notes

- **Unrun `.test.tsx` suite (16 files) — Shape 5 / Out of scope for this pass**: Needs a `vitest.config.*` mirroring `@/` path aliases and a root test script before assertions can be executed or mutated. Note specifically that `apps/web/src/tests/App.test.tsx:244-257` (*"handles global window custom event dispatches for quiz, matchmaker, spin, and chat"*) only asserts `APP_VIEW_STATE_KEY` is non-null in `localStorage` (written on mount) and never verifies any panel opened.
- **Duplicate `apps/web/src/**/*.test.ts` run**: `npm run test` invokes both `test:unit` (which walks `apps/web/src` and `api`) and `test:web` (which re-runs `apps/web/src/**/*.test.ts`). Functional coverage is unaffected, but runtime is doubled.
- **`agentSecurityStore.ts` `memoryAudit` buffer — Equivalent/internal**: In `NODE_ENV=test`, `memoryAudit` is write-only with no exported getter; persistence is now verified via the database `INSERT` path in `api/_lib/agentSecurityStore.test.ts`.
- **`api/_lib/pinAttemptStore.test.ts` `assert.doesNotReject` cases**: Intentional negative tests confirming database errors are swallowed rather than thrown (covered by sibling SQL-parameter tests).

---

## 4. Mutation Tooling

**Stryker** (`@stryker-mutator/*`) is **not** installed or configured in this repository. All mutation verification in this audit was executed via an inline Node script running `tsx --test` against real working-tree source files with:

- **Process-group timeout & reap**: child processes spawned with `detached: true` and killed via `process.kill(-child.pid, "SIGKILL")` on timeout so looping mutants cannot pin CPU.
- **Delivery verification**: exact substring match count checked to equal `1` before mutating, and exact source restored + verified byte-for-byte in `finally`.

If Stryker is adopted later, configure per-mutant timeouts with process-group termination and verify the runner executes the mutated TypeScript sources (and not a stale `dist/` build).
