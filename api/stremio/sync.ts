import type { Movie } from "../../apps/web/src/shared/types.js";
import {
  forbiddenResponse,
  jsonResponse,
  methodNotAllowedResponse,
  unauthorizedResponse,
} from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { isSameOriginRequest, requireProfileUser } from "../_lib/session.js";
import { readScopeStoredData } from "../_lib/state.js";
import {
  defaultStremioPoster,
  fetchStremioLibrary,
  getStremioAuthKey,
  planLibraryMerge,
  putStremioLibraryItems,
  readStremioCredentials,
  resolveStremioTitles,
  StremioApiError,
  toMergeTitles,
  type ResolveOptions,
  type StremioCredentials,
  type StremioPoster,
} from "../_lib/stremio.js";
import { withWebHandler } from "../_lib/webHandler.js";

/**
 * POST /api/stremio/sync — signed-in only.
 * Adds every Electron title to the configured Stremio account's Library and flags
 * Shared Seen titles as watched, without touching existing watch progress.
 * Body: { "dryRun": true } previews the counts without writing.
 */

export interface StremioSyncDeps {
  readMovies: () => Promise<Movie[]>;
  readCredentials: () => StremioCredentials | null;
  post: StremioPoster;
  resolveOptions?: ResolveOptions;
  now?: () => Date;
}

const defaultDeps: StremioSyncDeps = {
  readMovies: async () => (await readScopeStoredData("movies", { bypassCache: true })).clientData,
  readCredentials: () => readStremioCredentials(),
  post: defaultStremioPoster,
};

const readDryRun = async (request: Request): Promise<boolean> => {
  try {
    const text = await request.text();
    if (!text.trim()) return false;
    const body = JSON.parse(text) as { dryRun?: unknown };
    return body?.dryRun === true;
  } catch {
    return false;
  }
};

export async function stremioSyncHandler(
  request: Request,
  deps: StremioSyncDeps = defaultDeps,
): Promise<Response> {
  if (request.method !== "POST") {
    return methodNotAllowedResponse("POST");
  }

  const currentUser = requireProfileUser(request);
  if (!currentUser) {
    return unauthorizedResponse("Profile session required.");
  }
  if (!isSameOriginRequest(request)) {
    return forbiddenResponse("Cross-site requests not allowed.");
  }

  const credentials = deps.readCredentials();
  if (!credentials) {
    return jsonResponse(
      {
        error:
          "Stremio sync is not configured. Set STREMIO_EMAIL and STREMIO_PASSWORD (or STREMIO_AUTH_KEY) in the server environment.",
        code: "stremio_not_configured",
      },
      { status: 503 },
    );
  }

  const dryRun = await readDryRun(request);

  try {
    const movies = await deps.readMovies();
    const { resolved, unresolved } = await resolveStremioTitles(movies, deps.resolveOptions);
    const titles = toMergeTitles(resolved);

    const authKey = await getStremioAuthKey(credentials, deps.post);
    const existing = await fetchStremioLibrary(authKey, deps.post);
    const plan = planLibraryMerge(existing, titles, deps.now?.() ?? new Date());

    if (!dryRun) {
      await putStremioLibraryItems(authKey, plan.changes, deps.post);
    }

    logger.info(
      "[stremio] " + (dryRun ? "Previewed" : "Synced") + " library for " + currentUser + ": " +
        plan.added + " added, " + plan.updated + " updated, " + plan.unchanged + " unchanged, " +
        plan.watched + " newly watched, " + unresolved.length + " unresolved.",
    );

    return jsonResponse({
      dryRun,
      total: titles.length,
      added: plan.added,
      updated: plan.updated,
      unchanged: plan.unchanged,
      watched: plan.watched,
      sharedSeen: plan.sharedSeen,
      unresolved: unresolved.map((movie) => movie.title),
    });
  } catch (error) {
    if (error instanceof StremioApiError) {
      logger.warn("[stremio] Sync failed: " + error.message);
      return jsonResponse(
        { error: "Stremio rejected the sync request. Check the configured Stremio credentials.", code: "stremio_upstream" },
        { status: 502 },
      );
    }
    throw error;
  }
}

export default withWebHandler((request) => stremioSyncHandler(request));
