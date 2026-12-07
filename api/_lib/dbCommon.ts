import pg from "pg";

const { Pool } = pg;

export const cleanEnvValue = (value: string | undefined): string => {
  let normalized = (value || "").trim();

  while (
    normalized.length >= 2 &&
    ((normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'")))
  ) {
    normalized = normalized.slice(1, -1).trim();
  }

  return normalized;
};

export const getDatabaseUrl = (): string =>
  cleanEnvValue(
    process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_PRISMA_URL,
    // NOTE: VITE_DATABASE_URL is intentionally excluded here. VITE_* variables
    // are bundled into the client-side JavaScript by Vite, which would expose
    // the connection string to every browser. Use DATABASE_URL (server-only).
  );

export const needsSsl = (url: string): boolean => {
  try {
    const u = new URL(url);
    const sslmode = u.searchParams.get("sslmode");
    if (sslmode === "disable" || sslmode === "allow") return false;
    // Neon, Supabase, Railway, and most cloud Postgres hosts require SSL.
    const cloudHosts = [
      "neon.tech",
      "supabase.co",
      "railway.app",
      "render.com",
      "amazonaws.com",
    ];
    return cloudHosts.some((h) => u.hostname.includes(h));
  } catch {
    return false;
  }
};

const ALIAS_SSL_MODES = new Set(["prefer", "require", "verify-ca"]);

export const cleanDatabaseUrl = (url: string): string => {
  try {
    const u = new URL(url);
    u.searchParams.delete("channel_binding");
    const sslmode = u.searchParams.get("sslmode");
    if (sslmode && ALIAS_SSL_MODES.has(sslmode)) {
      u.searchParams.set("sslmode", "verify-full");
    }
    return u.toString();
  } catch {
    return url;
  }
};

export const createPostgresPool = (databaseUrl: string): pg.Pool => {
  const cleanUrl = cleanDatabaseUrl(databaseUrl);
  const poolConfig: pg.PoolConfig = {
    connectionString: cleanUrl,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  };
  if (needsSsl(cleanUrl)) {
    poolConfig.ssl = { rejectUnauthorized: true };
  }
  const pool = new Pool(poolConfig);
  pool.on("error", (err: Error) => {
    console.warn(
      "[postgres] Idle client connection error (pool will reconnect on next query):",
      err?.message ?? err,
    );
  });
  return pool;
};

const TRANSIENT_PG_CODES = new Set([
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08000", // connection_exception
  "08003", // connection_does_not_exist
  "08006", // connection_failure
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
]);

export const isTransientPostgresError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; message?: unknown };
  if (typeof err.code === "string" && TRANSIENT_PG_CODES.has(err.code)) {
    return true;
  }
  if (typeof err.message === "string") {
    const msg = err.message.toLowerCase();
    return (
      msg.includes("connection terminated unexpectedly") ||
      msg.includes("connection terminated") ||
      msg.includes("client has encountered a connection error") ||
      msg.includes("econnreset") ||
      msg.includes("socket hang up")
    );
  }
  return false;
};

const runQueryOnce = async <T extends object>(
  pool: pg.Pool,
  sql: string,
  params: unknown[],
): Promise<T[]> => {
  const client = await pool.connect();
  let clientError: Error | undefined;
  const onClientError = (err: Error) => {
    clientError = err;
  };
  const hasEventEmitter =
    typeof client.on === "function" && typeof client.off === "function";
  if (hasEventEmitter) {
    client.on("error", onClientError);
  }
  let releaseErr: Error | undefined;
  try {
    const result = await client.query(sql, params);
    return (result.rows ?? []) as T[];
  } catch (error) {
    if (error instanceof Error && isTransientPostgresError(error)) {
      releaseErr = error;
    }
    throw error;
  } finally {
    if (hasEventEmitter) {
      client.off("error", onClientError);
    }
    client.release(releaseErr ?? clientError);
  }
};

export const executePostgresQuery = async <T extends object>(
  pool: pg.Pool,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> => {
  try {
    return await runQueryOnce<T>(pool, sql, params);
  } catch (error) {
    if (isTransientPostgresError(error)) {
      return runQueryOnce<T>(pool, sql, params);
    }
    throw error;
  }
};
