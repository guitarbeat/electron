import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { spacing } from "../theme/tokens.ts";
import type { MainTab } from "../shared/types.ts";

/**
 * DOM, Preferences, Fonts and View Transitions Utilities
 */

export const copyTextToClipboard = async (value: string): Promise<void> => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const fallbackField = document.createElement("textarea");
  fallbackField.value = value;
  fallbackField.setAttribute("readonly", "true");
  fallbackField.style.position = "fixed";
  fallbackField.style.opacity = "0";
  fallbackField.style.pointerEvents = "none";

  document.body.appendChild(fallbackField);
  fallbackField.focus();
  fallbackField.select();

  const didCopy = document.execCommand("copy");
  document.body.removeChild(fallbackField);

  if (!didCopy) {
    throw new Error("Clipboard unavailable");
  }
};

export const subscribeMediaQuery = (
  query: string,
  onChange: (event: MediaQueryListEvent) => void,
): (() => void) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }

  try {
    const mq = window.matchMedia(query);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => {
        mq.removeEventListener("change", onChange);
      };
    }
    if (typeof mq.addListener === "function") {
      mq.addListener(onChange);
      return () => {
        mq.removeListener(onChange);
      };
    }
  } catch {
    // Ignore unsupported matchMedia errors on legacy embedded browsers
  }

  return () => undefined;
};

export const prefersReducedMotion = (): boolean => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

export const hasHoverCapability = (): boolean => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(hover: hover)").matches;
  } catch {
    return false;
  }
};

export const hasFinePointer = (): boolean => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(pointer: fine)").matches;
  } catch {
    return false;
  }
};

export const isChromaSpotlightEnabled = (): boolean =>
  !prefersReducedMotion() && hasHoverCapability() && hasFinePointer();

export const subscribeMotionPreferences = (
  onChange: () => void,
): (() => void) => {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const unsubMotion = subscribeMediaQuery(
    "(prefers-reduced-motion: reduce)",
    onChange,
  );
  const unsubHover = subscribeMediaQuery("(hover: hover)", onChange);

  return () => {
    unsubMotion();
    unsubHover();
  };
};

const SOUND_STORAGE_KEY = "uiSoundsEnabled";
const soundListeners = new Set<() => void>();

export const getStoredSoundPreference = (): boolean | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === "false") return false;
    if (raw === "true") return true;
    return null;
  } catch {
    return null;
  }
};

export const isSoundEnabled = (): boolean => {
  const stored = getStoredSoundPreference();
  if (stored !== null) return stored;
  return !prefersReducedMotion();
};

export const setSoundEnabled = (enabled: boolean): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore quota/privacy mode errors
  }
  soundListeners.forEach((listener) => listener());
};

export const subscribeSoundPreference = (
  onChange: () => void,
): (() => void) => {
  soundListeners.add(onChange);
  return () => {
    soundListeners.delete(onChange);
  };
};

export function scrollToWorkspaceSection(sectionId: string): boolean {
  if (typeof document === "undefined") return false;
  const section = document.getElementById(sectionId);
  if (!section) return false;

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  section.scrollIntoView({
    behavior: reducedMotion ? "auto" : "smooth",
    block: "start",
  });

  if (!section.hasAttribute("tabindex")) {
    section.setAttribute("tabindex", "-1");
  }

  window.requestAnimationFrame(() => {
    section.focus({ preventScroll: true });
  });

  return true;
}

const FEATURE_FONTS_STYLESHEET_ID = "electron-feature-fonts";
const FEATURE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Outfit:wght@300;400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Syne:wght@600;700;800&family=JetBrains+Mono:wght@400;500&display=swap";

export function loadFeatureFonts(): Promise<boolean> {
  if (typeof document === "undefined") {
    return Promise.resolve(false);
  }

  const existingLink = document.getElementById(FEATURE_FONTS_STYLESHEET_ID);
  if (existingLink) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.id = FEATURE_FONTS_STYLESHEET_ID;
    link.rel = "stylesheet";
    link.href = FEATURE_FONTS_HREF;

    link.onload = () => resolve(true);
    link.onerror = () => resolve(false);

    document.head.appendChild(link);
  });
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => {
    ready: Promise<void>;
    finished: Promise<void>;
    updateCallbackDone: Promise<void>;
  };
};

export function runWithViewTransition(
  callback: () => void,
  skip: boolean = false,
): void {
  if (typeof document === "undefined" || skip) {
    callback();
    return;
  }

  const doc = document as ViewTransitionDocument;
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  if (doc.startViewTransition && !reducedMotion) {
    doc.startViewTransition(callback);
    return;
  }

  callback();
}

export const scrollStorage = {
  save: (key: string, data: unknown) => {
    try {
      sessionStorage.setItem(`scroll_state_${key}`, JSON.stringify(data));
    } catch (e) {
      console.warn("Failed to save scroll state", e);
    }
  },
  load: <T,>(key: string): T | null => {
    try {
      const data = sessionStorage.getItem(`scroll_state_${key}`);
      return data ? JSON.parse(data) as T : null;
    } catch (e) {
      console.warn("Failed to load scroll state", e);
      return null;
    }
  },
  clear: (key: string) => {
    try {
      sessionStorage.removeItem(`scroll_state_${key}`);
    } catch (e) {
      console.warn("Failed to clear scroll state", e);
    }
  }
};

/** Merge Tailwind class names safely (clsx + twMerge). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ============================================================================
// Layout Utilities
// ============================================================================

export const layouts = {
  centeredContainer: {
    maxWidth: "1200px",
    margin: "0 auto",
    padding: `0 ${spacing.md}`,
  },
  grid: (columns: number = 1, gap: string = spacing.md) => ({
    display: "grid",
    gridTemplateColumns: `repeat(${columns}, 1fr)`,
    gap,
  }),
  stack: (gap: string = spacing.md) => ({
    display: "flex",
    flexDirection: "column" as const,
    gap,
  }),
  inlineStack: (gap: string = spacing.md) => ({
    display: "flex",
    alignItems: "center",
    gap,
  }),
  flexRow: (
    justifyContent: string = "flex-start",
    alignItems: string = "center",
    gap: string = spacing.md,
  ) => ({
    display: "flex",
    flexDirection: "row" as const,
    justifyContent,
    alignItems,
    gap,
  }),
  flexColumn: (
    justifyContent: string = "flex-start",
    alignItems: string = "stretch",
    gap: string = spacing.md,
  ) => ({
    display: "flex",
    flexDirection: "column" as const,
    justifyContent,
    alignItems,
    gap,
  }),
  spaceBetween: (
    direction: "row" | "column" = "row",
    gap: string = spacing.md,
  ) => ({
    display: "flex",
    flexDirection: direction,
    justifyContent: "space-between",
    alignItems: direction === "row" ? "center" : "stretch",
    gap,
  }),
};

// ============================================================================
// Collection Sorting & State Utilities
// ============================================================================

export interface CollectionSections<T, S> {
  suggestions: S[];
  queue: T[];
  completed: T[];
}

export type WorkspaceCollectionState = "loading" | "empty" | "content";

export interface WorkspaceCollectionStateInput {
  itemCount: number;
  suggestionCount: number;
  isLoadingItems: boolean;
  isLoadingSuggestions: boolean;
}

export function getWorkspaceCollectionState({
  itemCount,
  suggestionCount,
  isLoadingItems,
  isLoadingSuggestions,
}: WorkspaceCollectionStateInput): WorkspaceCollectionState {
  if (itemCount > 0 || suggestionCount > 0) {
    return "content";
  }
  if (isLoadingItems || isLoadingSuggestions) {
    return "loading";
  }
  return "empty";
}

export const compareCreatedAtDesc = (
  left: { createdAt: string },
  right: { createdAt: string },
): number =>
  new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();

export const compareCreatedAtAsc = (
  left: { createdAt: string },
  right: { createdAt: string },
): number => compareCreatedAtDesc(right, left);

export const compareStringsAlpha = (left: string, right: string): number =>
  left.localeCompare(right, undefined, { sensitivity: "base" });

/**
 * Builds standard collection sections (Suggestions, Queue, Completed)
 */
export function buildCollectionSections<T, S>(
  items: T[],
  suggestions: S[] = [],
  isCompleted: (item: T) => boolean,
): CollectionSections<T, S> {
  const queue: T[] = [];
  const completed: T[] = [];

  for (const item of items) {
    if (isCompleted(item)) {
      completed.push(item);
    } else {
      queue.push(item);
    }
  }

  return { suggestions, queue, completed };
}

/** Movies and places share one library workspace. */
export const isLibraryWorkspaceTab = (tab: MainTab): boolean =>
  tab === "movies" || tab === "places";

export const LIBRARY_TAB: MainTab = "movies";
export const LIBRARY_PLACES_ANCHOR_ID = "library-places";

export const libraryWorkspaceStackClass = (tab: MainTab): string =>
  isLibraryWorkspaceTab(tab)
    ? "app-workspace-stack--movies"
    : `app-workspace-stack--${tab}`;

export interface WorkspaceMeta {
  eyebrow: string;
  title: string;
  icon: string;
}

export type WorkspaceSectionKey = "incoming" | "queue" | "completed";

export type WorkspaceSectionAvailability = Partial<
  Record<WorkspaceSectionKey, boolean>
>;

export type WorkspaceSectionIds = Record<WorkspaceSectionKey, string>;

const INCOMING_LABELS = { desktop: "Incoming", mobile: "New" } as const;

const TAB_SECTION_LABELS = {
  movies: {
    queue: { desktop: "Movies", mobile: "All" },
    completed: { desktop: "Watched", mobile: "Done" },
  },
  places: {
    queue: { desktop: "To Try", mobile: "Try" },
    completed: { desktop: "Visited", mobile: "Done" },
  },
  messages: {
    queue: { desktop: "Messages", mobile: "All" },
    completed: { desktop: "Archived", mobile: "Done" },
  },
} as const;

export function workspaceSectionLabel(
  tab: MainTab,
  section: WorkspaceSectionKey,
  isMobile: boolean,
): string {
  if (section === "incoming") {
    return isMobile ? INCOMING_LABELS.mobile : INCOMING_LABELS.desktop;
  }

  const tabLabels = (
    TAB_SECTION_LABELS as Record<
      string,
      (typeof TAB_SECTION_LABELS)[keyof typeof TAB_SECTION_LABELS]
    >
  )[tab];
  if (!tabLabels) return section;
  const labels = tabLabels[section];
  return isMobile ? labels.mobile : labels.desktop;
}

export function workspaceSectionLabels(
  tab: MainTab,
  isMobile: boolean,
): Record<WorkspaceSectionKey, string> {
  return {
    incoming: workspaceSectionLabel(tab, "incoming", isMobile),
    queue: workspaceSectionLabel(tab, "queue", isMobile),
    completed: workspaceSectionLabel(tab, "completed", isMobile),
  };
}

const SECTION_IDS: Record<MainTab, WorkspaceSectionIds> = {
  movies: {
    incoming: "movies-section-incoming",
    queue: "movies-section-queue",
    completed: "movies-section-watched",
  },
  places: {
    incoming: "places-section-incoming",
    queue: "places-section-queue",
    completed: "places-section-visited",
  },
  messages: {
    incoming: "messages-section-incoming",
    queue: "messages-section-queue",
    completed: "messages-section-archived",
  },
};

export const workspaceSectionIds = (tab: MainTab): WorkspaceSectionIds =>
  SECTION_IDS[tab];

export const MOVIES_POSTER_GRID_MIN_COL = "clamp(4.25rem, 16vw, 5.5rem)";
export const MOVIES_POSTER_GRID_GAP = "0.25rem";
export const PLACES_GRID_MIN_COL = MOVIES_POSTER_GRID_MIN_COL;
export const PLACES_GRID_CLASS = "workspace-content places-grid";

export interface WorkspaceEmptyCopy {
  icon: string;
  title: string;
  copy: string;
  actionLabel?: string;
}

export const WORKSPACE_GLOBAL_EMPTY: Record<MainTab, WorkspaceEmptyCopy> = {
  movies: {
    icon: "film",
    title: "Your movie list is wide open",
    copy: "No movies lined up yet. Add something you both want to watch and kick off movie night.",
    actionLabel: "Add a movie",
  },
  places: {
    icon: "map-pin",
    title: "No places yet",
    copy: "Add a restaurant, café, park, or anywhere else you'd like to visit together.",
    actionLabel: "Add a place",
  },
  messages: {
    icon: "message",
    title: "No messages yet",
    copy: "Send a message to start the conversation.",
    actionLabel: "Send a message",
  },
};

export const WORKSPACE_SECTION_EMPTY: Record<
  MainTab,
  { completed: string; queue: string }
> = {
  movies: {
    completed: "No watched movies yet",
    queue: "Your movie list is wide open",
  },
  places: {
    completed: "No visited places yet",
    queue: "Search above to add your first spot",
  },
  messages: {
    completed: "No archived messages",
    queue: "No messages yet",
  },
};

export const WORKSPACE_LOADING_COPY: Record<
  MainTab,
  { emoji?: string; label: string }
> = {
  movies: { label: "Loading your movies…" },
  places: { label: "Loading your places…" },
  messages: { label: "Loading your messages…" },
};

export const WORKSPACE_TAB_CONTAINER: Record<MainTab, string> = {
  movies: "workspace-container",
  places: "workspace-container places-container",
  messages: "workspace-container messages-container",
};

const WORKSPACE_META: Record<MainTab, WorkspaceMeta> = {
  movies: {
    eyebrow: "Movies",
    title: "Movies",
    icon: "film",
  },
  places: {
    eyebrow: "Dates",
    title: "Date Ideas",
    icon: "map-pin",
  },
  messages: {
    eyebrow: "Messages",
    title: "Messages",
    icon: "message",
  },
};

export const getWorkspaceMeta = (tab: MainTab): WorkspaceMeta =>
  WORKSPACE_META[tab];

export const WORKSPACE_SKELETON_KEYS = {
  movies: {
    mobile: ["m1", "m2", "m3", "m4"],
    desktop: ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8"],
  },
  places: {
    mobile: ["p1", "p2", "p3", "p4"],
    desktop: ["p1", "p2", "p3", "p4", "p5", "p6"],
  },
  messages: {
    mobile: ["g1", "g2", "g3"],
    desktop: ["g1", "g2", "g3", "g4", "g5"],
  },
} as const;

/**
 * Stremio deep links.
 *
 * Formats follow Stremio's deep-link docs (stremio-addon-sdk docs/deep-links.md), which the
 * desktop, Android / Android TV, and web apps share:
 *   stremio:///detail/{type}/{id}/{videoId}   a title's page; for a movie the videoId is the
 *                                             IMDb id again, which opens its streams list
 *   stremio:///detail/series/{id}             a series' page with its episode list
 *   stremio:///search?search={query}          a search, used only when no IMDb id is known
 * On a TV, movie links add `?autoPlay=true`, which only Stremio's Android TV app honours: it
 * starts the first stream instead of stopping on the streams list.
 * The path needs three slashes. `stremio://detail/...` makes "detail" the URI host, so the
 * app opens without navigating anywhere.
 */

export type StremioTarget = "movie" | "series";

export interface StremioMediaObject {
  title: string;
  type?: string;
  mediaType?: string;
  category?: string;
  imdbID?: string;
  imdbId?: string;
}

const IMDB_ID = /^tt\d{5,}$/;

/** A real IMDb title id (tt + digits). Catalog ids such as TVMaze's `tv-123` are not. */
export function normalizeImdbId(value?: string | null): string | null {
  const clean = value?.trim().toLowerCase() ?? "";
  return IMDB_ID.test(clean) ? clean : null;
}

const SERIES_TYPES = new Set(["series", "tv", "show", "tvshow", "tv show", "tv series", "tv-series", "tvseries", "episode"]);

/** Stremio only knows "movie" and "series"; every TV spelling the data uses maps to series. */
export function toStremioType(...values: Array<string | null | undefined>): StremioTarget {
  return values.some((value) => value && SERIES_TYPES.has(value.trim().toLowerCase())) ? "series" : "movie";
}

export function buildStremioSearchUrl(query: string): string {
  const clean = query.trim();
  if (!clean) return "stremio:///";
  return `stremio:///search?search=${encodeURIComponent(clean)}`;
}

export interface StremioLinkOptions {
  /** Running on a TV, where Stremio's Android TV app can start a movie straight away. */
  isTv?: boolean;
}

export function buildStremioDetailUrl(
  type: StremioTarget,
  imdbId?: string | null,
  { isTv = false }: StremioLinkOptions = {},
): string | null {
  const id = normalizeImdbId(imdbId);
  if (!id) return null;
  if (type === "series") return `stremio:///detail/series/${id}`;
  return `stremio:///detail/movie/${id}/${id}${isTv ? "?autoPlay=true" : ""}`;
}

export function getStremioUrls(
  target: string | StremioMediaObject,
  typeArg: StremioTarget = "movie",
  imdbIdArg?: string | null,
  options: StremioLinkOptions = {},
): {
  detailUrl: string | null;
  searchUrl: string;
  appUrl: string;
  hasDirectImdbMatch: boolean;
} {
  let title = "";
  let type: StremioTarget = "movie";
  let imdbId: string | null | undefined = undefined;

  if (typeof target === "object" && target !== null) {
    title = target.title;
    type = toStremioType(target.mediaType || target.type, target.category);
    imdbId = normalizeImdbId(target.imdbID) ?? normalizeImdbId(target.imdbId) ?? imdbIdArg;
  } else {
    title = target;
    type = typeArg;
    imdbId = imdbIdArg;
  }

  const detailUrl = buildStremioDetailUrl(type, imdbId, options);
  const searchUrl = buildStremioSearchUrl(title);
  // Open the title itself when its IMDb id is known; search only as a fallback.
  const appUrl = detailUrl ?? searchUrl;
  const hasDirectImdbMatch = Boolean(detailUrl);

  return { detailUrl, searchUrl, appUrl, hasDirectImdbMatch };
}
