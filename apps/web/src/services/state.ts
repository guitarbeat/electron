/**
 * State service compatibility facade.
 *
 * Domain implementations live under `./state/`:
 * - `types.ts` — Scope definitions, envelopes, outbox & error types
 * - `primitives.ts` — Field normalizers and serial task runner
 * - `schemas.ts` — Zod validation schemas for persisted state scopes
 * - `normalizers.ts` — Domain record normalizers, cloners, and defaults
 * - `mocks.ts` — Opt-in local demo fixtures
 * - `session.ts` — Session token persistence and invalidation events
 * - `storage.ts` — Local snapshot cache, outbox storage, and status events
 * - `syncEngine.ts` — Server transport, outbox replay, read/mutate engine
 * - `messages.ts` — Message scope CRUD helpers
 */

export * from "./state/types.js";
export * from "./state/primitives.js";
export * from "./state/schemas.js";
export * from "./state/normalizers.js";
export * from "./state/mocks.js";
export * from "./state/session.js";
export * from "./state/storage.js";
export * from "./state/syncEngine.js";
export * from "./state/messages.js";
