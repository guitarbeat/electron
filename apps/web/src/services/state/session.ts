const SESSION_TOKEN_STORAGE_KEY = "movie_watch_session_token";
const SESSION_INVALID_EVENT = "movie-watch-session-invalid";

const isBrowser = (): boolean => typeof window !== "undefined";

export const sessionInvalidationEvent = SESSION_INVALID_EVENT;

export const notifySessionInvalid = (): void => {
  if (!isBrowser()) {
    return;
  }

  window.dispatchEvent(new CustomEvent(SESSION_INVALID_EVENT));
};

export const getStoredSessionToken = (): string | null => {
  if (!isBrowser()) {
    return null;
  }
  try {
    const token = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)?.trim();
    return token || null;
  } catch {
    return null;
  }
};

export const setStoredSessionToken = (token: string | null | undefined): void => {
  if (!isBrowser()) {
    return;
  }
  try {
    const cleaned = token?.trim();
    if (cleaned) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
};
