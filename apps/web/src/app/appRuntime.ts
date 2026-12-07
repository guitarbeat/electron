import { MAIN_TABS, type MainTab, type QuizResult, type User } from "../shared/types.ts";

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
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(APP_VIEW_STATE_KEY);
    if (!raw) {
      return null;
    }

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
  window.history.replaceState({}, "", next);
};

/**
 * The boot screen in index.html (#boot-splash) covers the app until the movie wall is ready,
 * so startup shows one loader instead of three. It fades out (opacity only) and is removed.
 */
const BOOT_FADE_MS = 360;
/** Never hold the boot screen longer than this after React mounts; the in-wall loader takes over. */
export const BOOT_SPLASH_MAX_MS = 3_000;

export function dismissBootSplash(): void {
  if (typeof document === "undefined") return;
  const splash = document.getElementById("boot-splash");
  if (!splash || splash.dataset.leaving === "true") return;
  splash.dataset.leaving = "true";
  splash.classList.add("is-leaving");
  window.setTimeout(() => splash.remove(), BOOT_FADE_MS);
}

const QUIZ_COMPLETION_STORAGE_KEY = "quiz-completed-by-user";
const QUIZ_OUTCOME_USER_STORAGE_KEY = "quiz-outcome-by-user";

const getQuizCompletionKey = (user: User | null) => user ?? "guest";

export const readQuizCompletionState = (user: User | null): boolean => {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const raw = window.localStorage.getItem(QUIZ_COMPLETION_STORAGE_KEY);
    if (!raw) {
      return false;
    }

    const parsed = JSON.parse(raw) as Partial<Record<string, boolean>>;
    return parsed[getQuizCompletionKey(user)] === true;
  } catch {
    window.localStorage.removeItem(QUIZ_COMPLETION_STORAGE_KEY);
    return false;
  }
};

export const writeQuizCompletionState = (
  user: User | null,
  completed: boolean,
) => {
  if (typeof window === "undefined") {
    return;
  }

  let nextState: Record<string, boolean> = {};

  try {
    const raw = window.localStorage.getItem(QUIZ_COMPLETION_STORAGE_KEY);
    if (raw) {
      nextState = JSON.parse(raw) as Record<string, boolean>;
    }
  } catch {
    nextState = {};
  }

  nextState[getQuizCompletionKey(user)] = completed;
  window.localStorage.setItem(
    QUIZ_COMPLETION_STORAGE_KEY,
    JSON.stringify(nextState),
  );
};

export const readUserQuizOutcome = (user: User | null): QuizResult | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(QUIZ_OUTCOME_USER_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<Record<string, QuizResult>>;
    const outcome = parsed[getQuizCompletionKey(user)];
    if (
      outcome &&
      typeof outcome.character === "string" &&
      typeof outcome.scores === "object" &&
      typeof outcome.percentages === "object"
    ) {
      return outcome;
    }
    return null;
  } catch {
    window.localStorage.removeItem(QUIZ_OUTCOME_USER_STORAGE_KEY);
    return null;
  }
};

export const writeUserQuizOutcome = (
  user: User | null,
  outcome: QuizResult | null,
) => {
  if (typeof window === "undefined") {
    return;
  }

  let nextState: Record<string, QuizResult | null> = {};

  try {
    const raw = window.localStorage.getItem(QUIZ_OUTCOME_USER_STORAGE_KEY);
    if (raw) {
      nextState = JSON.parse(raw) as Record<string, QuizResult | null>;
    }
  } catch {
    nextState = {};
  }

  if (outcome) {
    nextState[getQuizCompletionKey(user)] = outcome;
  } else {
    delete nextState[getQuizCompletionKey(user)];
  }

  window.localStorage.setItem(
    QUIZ_OUTCOME_USER_STORAGE_KEY,
    JSON.stringify(nextState),
  );
};

const TELEVISION_UA =
  /ElectronTV|\bAFT[A-Z0-9]{2,}\b|Silk|Kindle|Fire\s?TV|AmazonWebAppPlatform|smart-?tv|googletv|apple\s?tv|hbbtv|tizen|webos/i;

/** True for the Fire TV shell, a television browser, or an explicit `?tv=1` preview. */
export function isTelevisionRuntime(userAgent: string, search = ""): boolean {
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (new URLSearchParams(query).get("tv") === "1") return true;
  return TELEVISION_UA.test(userAgent);
}
