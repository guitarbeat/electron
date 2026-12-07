/**
 * Media metadata service compatibility facade.
 *
 * Domain implementations live under `./metadata/`:
 * - `types.ts` — Autocomplete, OMDb, MovieMetadata, and Wikipedia interfaces
 * - `config.ts` — API URLs, timeouts, cache eviction, and poster URL normalization
 * - `wikipedia.ts` — Wikipedia poster/summary lookup and title search fallback
 * - `omdb.ts` — OMDb search, metadata hydration, and TTL cache
 * - `tvmaze.ts` — TVMaze show search client
 * - `autocomplete.ts` — Multi-provider autocomplete aggregator and scorer
 */

export * from "./metadata/types.js";
export {
  OMDB_API_KEY,
  OMDB_DEFAULT_BASE_URL,
  TVMAZE_DEFAULT_BASE_URL,
  resolveConfig,
  OMDB_BASE,
  TVMAZE_BASE,
  METADATA_REQUEST_TIMEOUT_MS,
  AUTOCOMPLETE_REQUEST_TIMEOUT_MS,
  MOVIE_AUTOCOMPLETE_RESULT_LIMIT,
  MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT,
  OMDB_AUTH_FAILURE_CODE,
  OMDB_CONFIG_FAILURE_CODE,
  normalizePosterUrl,
} from "./metadata/config.js";
export {
  fetchWikipediaPosterOrSummary,
  fetchMoviePoster,
  wikipediaSearchPayloadToMovieResults,
} from "./metadata/wikipedia.js";
export {
  searchOmdbMovies,
  fetchOmdbMetadata,
  fetchMovieMetadata,
  fetchOmdbMetadataCached,
} from "./metadata/omdb.js";
export { searchTvMazeShows } from "./metadata/tvmaze.js";
export {
  mergeMovieAutocompleteResults,
  getCachedMovieAutocomplete,
  searchMovieAutocomplete,
} from "./metadata/autocomplete.js";
