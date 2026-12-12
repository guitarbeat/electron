import { getStoredSessionToken } from "../services/state/session.js";

export const STREMIO_MANIFEST_PATH = "/stremio/manifest.json";

export interface StremioSyncResult {
  dryRun: boolean;
  total: number;
  added: number;
  updated: number;
  unchanged: number;
  watched: number;
  sharedSeen: number;
  unresolved: string[];
}

export const buildStremioManifestUrl = (origin: string): string =>
  origin.replace(/\/+$/, "") + STREMIO_MANIFEST_PATH;

/** stremio:// install link: same host + path as the https manifest URL. */
export const buildStremioInstallUrl = (manifestUrl: string): string =>
  manifestUrl.replace(/^https?:\/\//, "stremio://");

export const describeStremioSync = (result: StremioSyncResult): string => {
  const parts = [
    result.added + " added",
    result.updated + " updated",
    result.watched + " marked watched",
  ];
  if (result.unresolved.length > 0) parts.push(result.unresolved.length + " not found");
  return "Stremio library synced: " + parts.join(" · ") + ".";
};

export const requestStremioSync = async (
  fetcher: typeof fetch = fetch,
  token: string | null = getStoredSessionToken(),
): Promise<StremioSyncResult> => {
  const response = await fetcher("/api/stremio/sync", {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({}),
  });
  const body = (await response.json().catch(() => null)) as
    | (StremioSyncResult & { error?: string })
    | null;
  if (!response.ok || !body) {
    throw new Error(body?.error || "Stremio sync failed (HTTP " + response.status + ").");
  }
  return body;
};
