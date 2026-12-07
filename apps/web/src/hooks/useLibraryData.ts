/**
 * Library data hooks compatibility barrel.
 *
 * Domain implementations live under `./data/`:
 * - `useSyncedScope.ts` — Scope query & mutation engine
 * - `useSuggestions.ts` — Generic suggestion collection and movie suggestions
 * - `useMovies.ts` — Watchlist CRUD, watched/watching toggles, and metadata hydration
 * - `useMoviesWorkspace.ts` — Workspace search, modals, and suggestion acceptance flows
 */

export { useMoviesScope, useSuggestionsScope } from "./data/useSyncedScope";
export {
  getPendingSuggestions,
  updateSuggestionStatus,
  useSuggestionCollection,
  useSuggestions,
  type BaseSuggestion,
  type SuggestionCollectionConfig,
  type SuggestionRecord,
} from "./data/useSuggestions";
export { useMovies } from "./data/useMovies";
export {
  useMoviesWorkspace,
  type UseMoviesWorkspaceOptions,
} from "./data/useMoviesWorkspace";
export { trackMetric } from "@/services/logger";
