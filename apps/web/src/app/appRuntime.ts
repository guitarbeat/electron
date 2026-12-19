import { MAIN_TABS, type MainTab, type QuizResult, type User } from "../shared/types.ts";
import {
  readStoredString,
  removeStoredKey,
  writeStoredString,
} from "../utils/core.ts";

export type { MainTab };

export const APP_VIEW_STATE_KEY = "electron.appViewState.v1";

export type LaunchGame = "quiz" | "matchmaker" | "spin";

export interface StoredAppViewState {
  activeTab: MainTab;
  showMessages?: boolean;
  initialGame?: LaunchGame | null;
}

export const parseLaunchGame = (
  value: string | null | undefined,
): LaunchGame | null => {
  if (!value) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "quiz") return "quiz";
  if (normalized === "matchmaker" || normalized === "spin-match") {
    return "matchmaker";
  }
  if (normalized === "spin") return "spin";
  return null;
};

export const readHashLaunchGame = (): LaunchGame | null => {
  if (typeof window === "undefined") {
    return null;
  }
  return parseLaunchGame(window.location.hash.replace(/^#/, ""));
};

export const parseMainTab = (
  value: string | null | undefined,
): MainTab | null => {
  if (value == null || value === "") {
    return null;
  }

  // Memories, places, and games now live inside the unified library workspace.
  // Preserve old links without exposing a stranded top-level workspace.
  if (
    value === "memories" ||
    value === "places" ||
    parseLaunchGame(value) !== null
  ) {
    return "movies";
  }

  return (MAIN_TABS as readonly string[]).includes(value)
    ? (value as MainTab)
    : null;
};

/** Read the main tab from the current URL hash, if present. */
export const readHashMainTab = (): MainTab | null => {
  if (typeof window === "undefined") {
    return null;
  }

  return parseMainTab(window.location.hash.replace(/^#/, ""));
};

export const readStoredAppViewState = (): StoredAppViewState | null => {
  const raw = readStoredString(APP_VIEW_STATE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredAppViewState>;
    return {
      activeTab: parseMainTab(parsed.activeTab) ?? "movies",
      showMessages: Boolean(parsed.showMessages),
    };
  } catch {
    return null;
  }
};

/** Resolve launch view state (hash → query → stored state → defaults). */
export const readInitialAppViewState = (): StoredAppViewState => {
  if (typeof window === "undefined") {
    return { activeTab: "movies", showMessages: false, initialGame: null };
  }

  const stored = readStoredAppViewState();
  const search = new URLSearchParams(window.location.search);
  const fromHash = readHashMainTab();
  const fromQuery = parseMainTab(search.get("tab"));
  const initialGame =
    readHashLaunchGame() ??
    parseLaunchGame(search.get("panel")) ??
    parseLaunchGame(search.get("tab"));

  const panelIsMessages = search.get("panel") === "messages";
  return {
    activeTab:
      fromHash ??
      fromQuery ??
      (panelIsMessages ? ("messages" as const) : null) ??
      stored?.activeTab ??
      "movies",
    showMessages: panelIsMessages || Boolean(stored?.showMessages),
    initialGame,
  };
};

/** Resolve the tab to show on first load. */
export const readInitialMainTab = (): MainTab =>
  readInitialAppViewState().activeTab;

/** True when the URL includes one-time launch shortcuts (?tab=, ?panel=). */
export const hasLaunchUrlShortcuts = (): boolean => {
  if (typeof window === "undefined") {
    return false;
  }

  const search = new URLSearchParams(window.location.search);
  return (
    parseMainTab(search.get("tab")) !== null ||
    search.get("panel") === "messages" ||
    parseLaunchGame(search.get("panel")) !== null
  );
};

/** Remove one-time launch shortcuts from the URL without navigation. */
export const stripLaunchUrlShortcuts = (): void => {
  if (typeof window === "undefined" || !hasLaunchUrlShortcuts()) {
    return;
  }

  const search = new URLSearchParams(window.location.search);
  search.delete("tab");
  search.delete("panel");
  const query = search.toString();
  const next = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  try {
    window.history.replaceState({}, "", next);
  } catch {
    // Restricted or opaque-origin contexts may block history.replaceState
  }
};

/**
 * The boot screen in index.html (#boot-splash) covers the app until the movie wall is ready,
 * so startup shows one loader instead of three. It hands off the thick curved difference border
 * cleanly and animates back to the resting viewport frame geometry.
 */
const BOOT_FADE_MS = 380;
const BOOT_SETTLE_MS = 950;
/** Never hold the boot screen longer than this after React mounts; the in-wall loader takes over. */
export const BOOT_SPLASH_MAX_MS = 3_000;

export function dismissBootSplash(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const splash = document.getElementById("boot-splash");
  if (splash && splash.dataset.leaving === "true") return;
  if (!splash && !root.hasAttribute("data-boot-loading")) return;

  let prefersReducedMotion = false;
  try {
    prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    prefersReducedMotion = false;
  }

  if (prefersReducedMotion) {
    root.removeAttribute("data-boot-loading");
    root.removeAttribute("data-boot-settling");
    if (splash) {
      splash.dataset.leaving = "true";
      splash.remove();
    }
    return;
  }

  const frameEl = document.querySelector<HTMLElement>(".viewport-frame");
  if (frameEl && typeof window !== "undefined") {
    void window.getComputedStyle(frameEl).borderTopWidth;
  }

  if (splash) {
    splash.dataset.leaving = "true";
  }

  if (typeof window !== "undefined") {
    const fallbackTimer = (
      window as unknown as { __electronBootFallbackTimer?: number }
    ).__electronBootFallbackTimer;
    if (typeof fallbackTimer === "number") {
      window.clearTimeout(fallbackTimer);
    }
  }

  let released = false;
  const releaseToNormalFrame = () => {
    if (released) return;
    released = true;
    root.setAttribute("data-boot-settling", "true");
    root.removeAttribute("data-boot-loading");
    if (splash) {
      splash.classList.add("is-leaving");
      window.setTimeout(() => splash.remove(), BOOT_FADE_MS);
    }
    window.setTimeout(() => {
      root.removeAttribute("data-boot-settling");
    }, BOOT_SETTLE_MS);
  };

  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => releaseToNormalFrame());
    window.setTimeout(releaseToNormalFrame, 120);
  } else {
    releaseToNormalFrame();
  }
}

const QUIZ_COMPLETION_STORAGE_KEY = "quiz-completed-by-user";
const QUIZ_OUTCOME_USER_STORAGE_KEY = "quiz-outcome-by-user";

const getQuizCompletionKey = (user: User | null) => user ?? "guest";

const readStoredJsonRecord = <T>(
  storageKey: string,
  clearOnCorrupt = false,
): Record<string, T> => {
  const raw = readStoredString(storageKey);
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
  } catch {
    if (clearOnCorrupt) {
      removeStoredKey(storageKey);
    }
  }
  return {};
};

export const readQuizCompletionState = (user: User | null): boolean =>
  readStoredJsonRecord<boolean>(QUIZ_COMPLETION_STORAGE_KEY, true)[
    getQuizCompletionKey(user)
  ] === true;

export const writeQuizCompletionState = (
  user: User | null,
  completed: boolean,
) => {
  const nextState = readStoredJsonRecord<boolean>(QUIZ_COMPLETION_STORAGE_KEY);
  nextState[getQuizCompletionKey(user)] = completed;
  writeStoredString(QUIZ_COMPLETION_STORAGE_KEY, JSON.stringify(nextState));
};

export const readUserQuizOutcome = (user: User | null): QuizResult | null => {
  const outcome = readStoredJsonRecord<QuizResult>(
    QUIZ_OUTCOME_USER_STORAGE_KEY,
    true,
  )[getQuizCompletionKey(user)];
  if (
    outcome &&
    typeof outcome.character === "string" &&
    typeof outcome.scores === "object" &&
    outcome.scores !== null &&
    typeof outcome.percentages === "object" &&
    outcome.percentages !== null
  ) {
    return outcome;
  }
  return null;
};

export const writeUserQuizOutcome = (
  user: User | null,
  outcome: QuizResult | null,
) => {
  const nextState = readStoredJsonRecord<QuizResult | null>(
    QUIZ_OUTCOME_USER_STORAGE_KEY,
  );
  if (outcome) {
    nextState[getQuizCompletionKey(user)] = outcome;
  } else {
    delete nextState[getQuizCompletionKey(user)];
  }
  writeStoredString(QUIZ_OUTCOME_USER_STORAGE_KEY, JSON.stringify(nextState));
};

const TELEVISION_UA =
  /ElectronTV|\bAFT[A-Z0-9]{2,}\b|Silk|Kindle|Fire\s?TV|AmazonWebAppPlatform|smart-?tv|googletv|apple\s?tv|hbbtv|tizen|webos/i;

/** True for the Fire TV shell, a television browser, or an explicit `?tv=1` preview. */
export function isTelevisionRuntime(userAgent: string, search = ""): boolean {
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (new URLSearchParams(query).get("tv") === "1") return true;
  return TELEVISION_UA.test(userAgent);
}
