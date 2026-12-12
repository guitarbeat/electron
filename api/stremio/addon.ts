import type { Movie } from "../../apps/web/src/shared/types.js";
import { emptyResponse, jsonResponse, methodNotAllowedResponse } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { readScopeStoredData } from "../_lib/state.js";
import {
  buildCatalogMetas,
  buildStremioManifest,
  isStremioCatalogId,
  isStremioType,
  parseStremioExtra,
  type ResolveOptions,
} from "../_lib/stremio.js";
import { withWebHandler } from "../_lib/webHandler.js";

/**
 * Public Stremio catalog add-on, served at /stremio/manifest.json and
 * /stremio/catalog/:type/:id(/:extra).json (rewritten here by vercel.json and the
 * Vite dev adapter). Install URL: https://electron.alw.lol/stremio/manifest.json
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};
const MANIFEST_CACHE = "public, max-age=3600, s-maxage=3600";
const CATALOG_CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

const addonJson = (body: unknown, cacheControl: string, status = 200): Response =>
  jsonResponse(body, {
    status,
    headers: { ...CORS_HEADERS, "Cache-Control": cacheControl },
  });

export const resolveAddonPath = (request: Request): string => {
  const url = new URL(request.url, "http://localhost");
  const configured = url.searchParams.get("stremioPath");
  const raw =
    configured ??
    url.pathname.replace(/^\/api\/stremio\/addon\/?/, "").replace(/^\/stremio\/?/, "");
  return decodeURIComponent(raw).replace(/^\/+|\/+$/g, "");
};

export interface AddonDeps {
  readMovies: () => Promise<Movie[]>;
  resolveOptions?: ResolveOptions;
}

const defaultDeps: AddonDeps = {
  readMovies: async () => {
    const stored = await readScopeStoredData("movies");
    return stored.clientData;
  },
};

export async function stremioAddonHandler(
  request: Request,
  deps: AddonDeps = defaultDeps,
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return emptyResponse({ status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return methodNotAllowedResponse("GET, OPTIONS");
  }

  const path = resolveAddonPath(request);
  if (path === "" || path === "manifest.json") {
    return addonJson(buildStremioManifest(), MANIFEST_CACHE);
  }

  const match = /^catalog\/([^/]+)\/([^/]+?)(?:\/([^/]+?))?\.json$/.exec(path);
  if (!match) {
    return addonJson({ error: "Not found." }, "no-store", 404);
  }
  const [, type, catalogId, extra] = match;
  if (!isStremioType(type) || !isStremioCatalogId(catalogId)) {
    return addonJson({ metas: [] }, CATALOG_CACHE);
  }

  try {
    const movies = await deps.readMovies();
    const { skip } = parseStremioExtra(extra);
    const metas = await buildCatalogMetas(movies, type, catalogId, skip, deps.resolveOptions);
    return addonJson({ metas }, CATALOG_CACHE);
  } catch (error) {
    logger.error("Failed to build Stremio catalog " + type + "/" + catalogId + ":", error);
    return addonJson({ metas: [], error: "Catalog temporarily unavailable." }, "no-store", 503);
  }
}

export default withWebHandler((request) => stremioAddonHandler(request));
