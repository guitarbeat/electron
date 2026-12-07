import {
  readStoredString,
  removeStoredKey,
  writeStoredString,
} from "../../utils/core.js";

const SESSION_TOKEN_STORAGE_KEY = "movie_watch_session_token";
const SESSION_INVALID_EVENT = "movie-watch-session-invalid";

export const sessionInvalidationEvent = SESSION_INVALID_EVENT;

export const notifySessionInvalid = (): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new CustomEvent(SESSION_INVALID_EVENT));
};

export const getStoredSessionToken = (): string | null =>
  readStoredString(SESSION_TOKEN_STORAGE_KEY)?.trim() || null;

export const setStoredSessionToken = (token: string | null | undefined): void => {
  const cleaned = token?.trim();
  if (cleaned) {
    writeStoredString(SESSION_TOKEN_STORAGE_KEY, cleaned);
  } else {
    removeStoredKey(SESSION_TOKEN_STORAGE_KEY);
  }
};
