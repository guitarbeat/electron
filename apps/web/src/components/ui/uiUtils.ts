import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { colors, radius, spacing, zIndex } from "../../theme/tokens.ts";
import {
  SYNC_WARNING_CLIENT_NETWORK,
  SYNC_WARNING_OUTBOX,
} from "../../services/state/storage.js";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const trapFocusOnTab = (
  event: KeyboardEvent | ReactKeyboardEvent,
  container: HTMLElement | null,
): void => {
  if (event.key !== "Tab" || !container) return;

  const focusableNodes = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((node) => !node.hasAttribute("disabled"));

  if (!focusableNodes.length) {
    event.preventDefault();
    return;
  }

  const [first] = focusableNodes;
  const last = focusableNodes[focusableNodes.length - 1] ?? first;
  const active = document.activeElement as HTMLElement | null;

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
    return;
  }

  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
};

export const isFocusWithin = (container: HTMLElement | null): boolean => {
  if (!container) return false;
  const active = document.activeElement as HTMLElement | null;
  return active !== null && container.contains(active);
};

export const getModalOverlayStyle = (
  backgroundColor: string = colors.overlay,
  alignItems: CSSProperties["alignItems"] = "center",
  padding: CSSProperties["padding"] = spacing.md,
): CSSProperties => ({
  position: "fixed",
  inset: 0,
  backgroundColor,
  backdropFilter: "blur(4px)",
  display: "flex",
  justifyContent: "center",
  alignItems,
  zIndex: zIndex.modal,
  padding,
});

export const getModalCloseButtonStyle = (): CSSProperties => ({
  position: "absolute",
  top: spacing.sm,
  right: spacing.sm,
  width: "34px",
  height: "34px",
  borderRadius: radius.full,
  border: `1px solid ${colors.borderSubtle}`,
  background: colors.surface2,
  color: colors.textPrimary,
  cursor: "pointer",
  lineHeight: 1,
});

/** Builds the CSS box-shadow string scaled by intensity */
export function getShadowStyle(intensity: number): string {
  if (intensity <= 0) return "none";
  const offsetX = Math.round(4 * intensity);
  const offsetY = Math.round(6 * intensity);
  const blur = Math.round(34 * intensity);
  const alpha = Math.min(0.75 * intensity, 1);
  return `${offsetX}px ${offsetY}px ${blur}px rgba(0, 0, 0, ${alpha})`;
}

/**
 * Fairly interleaves multiple streams of items (e.g. movies, suggestions, places)
 * based on their relative proportions without creating long homogeneous runs.
 *
 * @param streams Multiple arrays of items to interleave.
 * @returns A single unified array containing all elements in balanced, interleaved order.
 */
export function interleaveCollectionItems(
  ...streams: (React.ReactNode[] | undefined)[]
): React.ReactNode[] {
  const activeStreams = streams.filter((stream): stream is React.ReactNode[] =>
    Boolean(stream && stream.length > 0),
  );
  if (activeStreams.length === 0) return [];
  if (activeStreams.length === 1) return [...activeStreams[0]];

  const totalItemCount = activeStreams.reduce(
    (sum, stream) => sum + stream.length,
    0,
  );
  const streamReadPointers = activeStreams.map(() => 0);
  const interleavedResult: React.ReactNode[] = [];

  for (let stepIndex = 0; stepIndex < totalItemCount; stepIndex++) {
    let optimalStreamIndex = -1;
    let maximumLag = -Infinity;

    for (
      let streamIndex = 0;
      streamIndex < activeStreams.length;
      streamIndex++
    ) {
      const currentStream = activeStreams[streamIndex];
      const currentPointer = streamReadPointers[streamIndex];

      if (currentPointer < currentStream.length) {
        const idealFraction = (stepIndex + 1) / totalItemCount;
        const currentFraction = currentPointer / currentStream.length;
        const lagDifference = idealFraction - currentFraction;

        if (lagDifference > maximumLag) {
          maximumLag = lagDifference;
          optimalStreamIndex = streamIndex;
        }
      }
    }

    if (optimalStreamIndex !== -1) {
      const selectedItem =
        activeStreams[optimalStreamIndex][
          streamReadPointers[optimalStreamIndex]
        ];
      interleavedResult.push(selectedItem);
      streamReadPointers[optimalStreamIndex]++;
    }
  }

  return interleavedResult;
}

/**
 * Calculates a penalty score for placing a candidate item at a specific grid position,
 * penalizing spatial proximity to identical duplicate items.
 */
function calculateNeighborPenalty(
  candidateIndex: number,
  columnIndex: number,
  rowIndex: number,
  grid: number[][],
  itemFrequencies: number[],
  cardsPerBand: number,
): number {
  let penalty = itemFrequencies[candidateIndex] * 12;

  // 1. Vertical neighbors within the same column
  const verticalLookback = Math.min(cardsPerBand - 1, 3);
  for (let distance = 1; distance <= verticalLookback; distance++) {
    const priorRow = (rowIndex - distance + cardsPerBand) % cardsPerBand;
    if (grid[columnIndex][priorRow] === candidateIndex) {
      penalty += distance === 1 ? 5000 : distance === 2 ? 1500 : 500;
    }
  }

  // 2. Horizontal and diagonal neighbors in immediate left column
  if (columnIndex > 0) {
    for (let rowOffset = -2; rowOffset <= 2; rowOffset++) {
      const neighborRow = (rowIndex + rowOffset + cardsPerBand) % cardsPerBand;
      if (grid[columnIndex - 1][neighborRow] === candidateIndex) {
        penalty +=
          rowOffset === 0 ? 6000 : Math.abs(rowOffset) === 1 ? 2500 : 800;
      }
    }
  }

  // 3. Horizontal and diagonal neighbors two columns to the left
  if (columnIndex > 1) {
    for (let rowOffset = -1; rowOffset <= 1; rowOffset++) {
      const neighborRow = (rowIndex + rowOffset + cardsPerBand) % cardsPerBand;
      if (grid[columnIndex - 2][neighborRow] === candidateIndex) {
        penalty += rowOffset === 0 ? 1200 : 400;
      }
    }
  }

  // Add deterministic jitter to break ties evenly
  const deterministicJitter =
    (((columnIndex * 37 + rowIndex * 19 + candidateIndex * 13) % 23) / 23) *
    0.1;
  return penalty + deterministicJitter;
}

/**
 * Generates an optimal 2D poster distribution matrix that minimizes duplicate neighbors
 * across adjacent columns and vertical rows.
 *
 * @param posterCards The list of card ReactNodes to distribute.
 * @param columnCount Number of visual columns in the wall.
 * @param cardsPerBand Number of cards per repeated band in each column.
 * @returns A 2D array [columns][rows] of ReactNodes.
 */
export function computePosterMatrix(
  posterCards: React.ReactNode[],
  columnCount: number,
  cardsPerBand: number,
): React.ReactNode[][] {
  const totalCards = posterCards.length;
  if (totalCards === 0) return [];

  if (totalCards === 1) {
    const singleCard = posterCards[0];
    return Array.from({ length: columnCount }, (_, columnIndex) =>
      Array.from({ length: cardsPerBand }, (_, rowIndex) =>
        React.isValidElement(singleCard)
          ? React.cloneElement(singleCard, {
              key: `col-${columnIndex}-card-${rowIndex}-0`,
            })
          : singleCard,
      ),
    );
  }

  const grid: number[][] = Array.from({ length: columnCount }, () =>
    Array(cardsPerBand).fill(-1),
  );
  const itemFrequencies = Array(totalCards).fill(0);

  for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
    for (let rowIndex = 0; rowIndex < cardsPerBand; rowIndex++) {
      let optimalCandidateIndex = 0;
      let lowestPenalty = Infinity;

      for (
        let candidateIndex = 0;
        candidateIndex < totalCards;
        candidateIndex++
      ) {
        const candidatePenalty = calculateNeighborPenalty(
          candidateIndex,
          columnIndex,
          rowIndex,
          grid,
          itemFrequencies,
          cardsPerBand,
        );

        if (candidatePenalty < lowestPenalty) {
          lowestPenalty = candidatePenalty;
          optimalCandidateIndex = candidateIndex;
        }
      }

      grid[columnIndex][rowIndex] = optimalCandidateIndex;
      itemFrequencies[optimalCandidateIndex]++;
    }
  }

  return grid.map((columnIndices, columnIndex) =>
    columnIndices.map((itemIndex, rowIndex) => {
      const cardElement = posterCards[itemIndex];
      return React.isValidElement(cardElement)
        ? React.cloneElement(cardElement, {
            key: `col-${columnIndex}-row-${rowIndex}-item-${itemIndex}`,
          })
        : cardElement;
    }),
  );
}

export interface SyncBannerContent {
  badge: string;
  title: string;
  description: string;
  whatItMeans: string;
  recommendedAction: string;
  debugHints: string[];
  copyPayload: string;
  accent: string;
  border: string;
  tone: "polite" | "assertive";
  occurredAt: string;
}

export interface SyncBannerInput {
  isBlocked?: boolean;
  label?: string;
}

export interface SyncBannerProps {
  isBlocked?: boolean;
  onRetry?: () => Promise<void> | void;
  label?: string;
}

type SyncBannerIssue =
  | "blocked"
  | "outbox"
  | "network"
  | "missing_database"
  | "database_failure"
  | "shared_state_load"
  | "generic";

const missingDatabasePattern =
  /DATABASE_URL is not configured|missing DATABASE_URL|VITE_DATABASE.*development/i;

const databaseFailurePattern =
  /Neon|Postgres|database|rate limit|HTTP (401|403|404|429)|could not be (loaded|saved)|Health check could not list shared state/i;

const sharedStateLoadPattern =
  /Neon|Postgres|shared state could not be loaded/i;

const isOutboxLabel = (text: string): boolean =>
  text === SYNC_WARNING_OUTBOX || /waiting to sync to the server/i.test(text);

const isNetworkLabel = (text: string): boolean =>
  text === SYNC_WARNING_CLIENT_NETWORK ||
  /Could not reach the app sync API|Saving on this device/i.test(text);

const classifySyncBannerIssue = ({
  isBlocked,
  label,
}: SyncBannerInput): SyncBannerIssue => {
  if (isBlocked) {
    return "blocked";
  }

  const text = label ?? "";

  if (isOutboxLabel(text)) {
    return "outbox";
  }

  if (isNetworkLabel(text)) {
    return "network";
  }

  if (missingDatabasePattern.test(text)) {
    return "missing_database";
  }

  if (databaseFailurePattern.test(text)) {
    return "database_failure";
  }

  if (sharedStateLoadPattern.test(text)) {
    return "shared_state_load";
  }

  return "generic";
};

/** Copy payloads use a different branch order than user-facing hints. */
const classifySyncBannerCopyIssue = ({
  isBlocked,
  label,
}: SyncBannerInput): SyncBannerIssue => {
  if (isBlocked) {
    return "blocked";
  }

  const text = label ?? "";

  if (databaseFailurePattern.test(text)) {
    return "database_failure";
  }

  if (isNetworkLabel(text)) {
    return "network";
  }

  if (missingDatabasePattern.test(text)) {
    return "missing_database";
  }

  return "generic";
};

const DEBUG_HINTS: Record<SyncBannerIssue, string[]> = {
  blocked: [
    "Cause: remote sync conflict (local and shared edits diverged).",
    "Verify: reload the app and confirm both tabs show the latest shared state.",
    "Next step: retry sync after refresh.",
  ],
  outbox: [
    "Cause: one or more changes are still queued for the server.",
    "Verify: stay online and use Retry sync, or wait for the next successful save.",
    "State: local edits are preserved until the queue clears.",
  ],
  network: [
    "Cause: this browser could not reach /api/state (dev server offline, wrong origin, or offline).",
    "Verify: run pnpm dev and open the URL printed in the terminal (not :5000 on macOS — AirPlay uses that port).",
    "State: showing cached local data until the API responds.",
  ],
  missing_database: [
    "Cause: shared backend is not configured.",
    "Verify: set DATABASE_URL (server), or VITE_DATABASE_URL during local Vite, then restart dev server.",
    "State: writes are currently local-only until config is fixed.",
  ],
  database_failure: [
    "Cause: the shared Postgres database rejected the request, the URL was wrong, or rate limits applied.",
    "Verify: DATABASE_URL points to the Neon pooled connection string; retry after cooldown.",
    "State: writes may be local-only until Neon accepts requests.",
  ],
  shared_state_load: [
    "Cause: shared state uses Neon Postgres.",
    "Verify: environment variables, server logs, and https://status.neon.tech.",
    "State: writes are local-only until reads succeed.",
  ],
  generic: [
    "Cause: shared state could not be synchronized.",
    "Verify: server logs, .env.local, and browser Network requests to /api/state.",
    "State: writes are currently local-only until sync recovers.",
  ],
};

const FRIENDLY_CONTENT: Record<
  SyncBannerIssue,
  Pick<SyncBannerContent, "title" | "description" | "whatItMeans" | "recommendedAction">
> = {
  blocked: {
    title: "Sync conflict",
    description: "A change from another device clashed with a local change.",
    whatItMeans: "Nothing is lost — your local changes are still here.",
    recommendedAction: "Refresh the page, then select Retry sync to resolve the conflict.",
  },
  outbox: {
    title: "Saving in background…",
    description: "A recent change is still waiting to reach the shared backup.",
    whatItMeans: "Everything is safe on this device right now.",
    recommendedAction:
      "Stay connected and it will sync automatically, or select Retry sync to push it now.",
  },
  network: {
    title: "Saved on this device",
    description: "You're offline — changes stay here until you're back online.",
    whatItMeans: "Your watchlist and notes are safe locally.",
    recommendedAction: "When you're online again, select Retry sync.",
  },
  missing_database: {
    title: "Shared backup not set up",
    description: "The app is running without a shared storage backend.",
    whatItMeans:
      "Changes only save on this device and won't appear for the other person.",
    recommendedAction: "Add DATABASE_URL to the environment to enable sharing.",
  },
  database_failure: {
    title: "Shared backup unavailable",
    description:
      "The sync service declined the connection — possibly credentials or permissions.",
    whatItMeans:
      "Your changes are safe locally. The other person may not see updates yet.",
    recommendedAction:
      "Select Retry sync to try again. If it keeps failing, check the Neon database URL.",
  },
  shared_state_load: {
    title: "Sync unavailable",
    description: "The shared backup couldn't be reached right now.",
    whatItMeans: "Your changes are safe on this device for now.",
    recommendedAction: "Select Retry sync to try again.",
  },
  generic: {
    title: "Sync unavailable",
    description: "The shared backup couldn't be reached right now.",
    whatItMeans: "Your changes are safe on this device for now.",
    recommendedAction: "Select Retry sync to try again.",
  },
};

const ISSUE_STYLING: Record<
  SyncBannerIssue,
  Pick<SyncBannerContent, "badge" | "accent" | "border" | "tone">
> = {
  blocked: {
    badge: "Action needed",
    accent: "rgba(255, 189, 89, 0.16)",
    border: "rgba(255, 189, 89, 0.45)",
    tone: "assertive",
  },
  outbox: {
    badge: "Saving…",
    accent: "rgba(255, 189, 89, 0.12)",
    border: "rgba(255, 189, 89, 0.32)",
    tone: "polite",
  },
  network: {
    badge: "Offline",
    accent: "rgba(125, 211, 252, 0.12)",
    border: "rgba(125, 211, 252, 0.28)",
    tone: "polite",
  },
  missing_database: {
    badge: "Local only",
    accent: "rgba(125, 211, 252, 0.1)",
    border: "rgba(125, 211, 252, 0.25)",
    tone: "polite",
  },
  database_failure: {
    badge: "Sync issue",
    accent: "rgba(255, 87, 87, 0.1)",
    border: "rgba(255, 120, 120, 0.35)",
    tone: "assertive",
  },
  shared_state_load: {
    badge: "Sync paused",
    accent: "rgba(255, 189, 89, 0.12)",
    border: "rgba(255, 189, 89, 0.32)",
    tone: "polite",
  },
  generic: {
    badge: "Sync paused",
    accent: "rgba(255, 189, 89, 0.12)",
    border: "rgba(255, 189, 89, 0.32)",
    tone: "polite",
  },
};

const formatTimestamp = (): string => {
  const now = new Date();
  return now.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const buildCopyPayload = ({
  issue,
  label,
  occurredAt,
}: SyncBannerInput & {
  issue: SyncBannerIssue;
  occurredAt: string;
}): string => {
  const text = label ?? "";
  const header = `[SYNC ERROR] ${occurredAt}`;
  const appCtx = `App: electron — shared movie night app (React + Vite frontend, serverless Node API)`;

  if (issue === "blocked") {
    return [
      header,
      appCtx,
      "",
      `Problem: sync conflict — local and remote edits diverged.`,
      `The app stores shared data (watchlist, messages, etc.) in Neon Postgres.`,
      `Two devices wrote conflicting changes at the same time.`,
      "",
      `Fix: reload the page, then retry sync.`,
      "",
      `Relevant file: api/_lib/sharedStateStore.ts`,
    ].join("\n");
  }

  if (issue === "database_failure") {
    return [
      header,
      appCtx,
      "",
      `Problem: Neon Postgres sync failed.`,
      `Raw error: ${text}`,
      "",
      `How sync works:`,
      `  The server reads/writes shared app data via Neon using DATABASE_URL.`,
      `  api/_lib/sharedStateStore.ts stores one JSON document per state scope.`,
      "",
      `Required env vars (set in .env.local or deploy secrets):`,
      `  DATABASE_URL — Neon pooled Postgres connection string`,
      "",
      `Likely causes:`,
      `  1. DATABASE_URL is missing or expired`,
      `  2. Connection string points at the wrong database`,
      `  3. Database limit hit — wait and retry`,
      "",
      `Relevant files:`,
      `  api/_lib/sharedStateStore.ts  — database read/write logic`,
      `  api/_lib/state.ts             — state scope handlers`,
      `  .env.local                    — where env vars should be defined`,
    ].join("\n");
  }

  if (issue === "network") {
    return [
      header,
      appCtx,
      "",
      `Problem: frontend can't reach the sync API endpoint (/api/state).`,
      `Raw error: ${text}`,
      "",
      `How sync works:`,
      `  The React frontend polls GET /api/state/:scope and writes via POST mutate.`,
      `  These are serverless functions in the api/ directory.`,
      "",
      `Likely causes:`,
      `  1. Dev server not running (run: pnpm dev)`,
      `  2. Wrong origin — app must be served from the same host as the API`,
      `  3. Browser is offline`,
      "",
      `Relevant files:`,
      `  apps/web/src/services/state/syncEngine.ts — fetch calls to /api/state`,
      `  api/state/[scope].ts               — API route entry point`,
    ].join("\n");
  }

  if (issue === "missing_database") {
    return [
      header,
      appCtx,
      "",
      `Problem: DATABASE_URL is missing — shared backend not configured.`,
      `Raw error: ${text}`,
      "",
      `Required env vars (set in .env.local or deploy secrets):`,
      `  DATABASE_URL — Neon pooled Postgres connection string`,
      "",
      `Without these, all writes are local-only and won't sync to the other person.`,
      "",
      `Relevant file: api/_lib/sharedStateStore.ts`,
    ].join("\n");
  }

  return [
    header,
    appCtx,
    "",
    `Problem: shared database sync failed.`,
    text ? `Raw error: ${text}` : `No additional error detail available.`,
    "",
    `The app syncs data via Neon Postgres (api/_lib/sharedStateStore.ts).`,
    `Check: DATABASE_URL, server logs, and network requests to /api/state.`,
  ].join("\n");
};

const isDevBuild = (): boolean =>
  typeof import.meta !== "undefined" && import.meta.env?.DEV
    ? Boolean(import.meta.env.DEV)
    : process.env.NODE_ENV !== "production";

export const shouldShowSyncBanner = ({
  isBlocked,
  label,
}: SyncBannerInput): boolean => {
  if (isBlocked) {
    return true;
  }

  const issue = classifySyncBannerIssue({ isBlocked, label });

  if (issue === "missing_database") {
    return false;
  }

  if (issue === "network" && isDevBuild()) {
    return false;
  }

  return true;
};

export const getSyncBannerContent = ({
  isBlocked,
  label,
}: SyncBannerInput): SyncBannerContent => {
  const occurredAt = formatTimestamp();
  const issue = classifySyncBannerIssue({ isBlocked, label });
  const copyIssue = classifySyncBannerCopyIssue({ isBlocked, label });

  return {
    ...ISSUE_STYLING[issue],
    ...FRIENDLY_CONTENT[issue],
    debugHints: DEBUG_HINTS[issue],
    copyPayload: buildCopyPayload({
      issue: copyIssue,
      isBlocked,
      label,
      occurredAt,
    }),
    occurredAt,
  };
};

export function getNextListIndex(
  currentIndex: number,
  direction: "next" | "previous",
  resultCount: number,
): number {
  if (resultCount <= 0) {
    return -1;
  }

  if (direction === "next") {
    if (currentIndex < 0 || currentIndex >= resultCount - 1) {
      return 0;
    }

    return currentIndex + 1;
  }

  if (currentIndex <= 0) {
    return resultCount - 1;
  }

  return currentIndex - 1;
}

export function getListEnterSelectionIndex(
  activeIndex: number,
  resultCount: number,
): number {
  if (resultCount <= 0) {
    return -1;
  }

  if (activeIndex >= 0 && activeIndex < resultCount) {
    return activeIndex;
  }

  return 0;
}

export const useWorkspaceAutocompleteNavigation = () => {
  const [activeIndex, setActiveIndex] = useState(-1);
  const resetActiveIndex = useCallback(() => setActiveIndex(-1), []);
  const moveActiveIndex = useCallback(
    (direction: "next" | "previous", resultCount: number) =>
      setActiveIndex((currentIndex) =>
        getNextListIndex(currentIndex, direction, resultCount),
      ),
    [],
  );
  const getEnterSelectionIndex = useCallback(
    (resultCount: number) =>
      getListEnterSelectionIndex(activeIndex, resultCount),
    [activeIndex],
  );

  return {
    activeIndex,
    setActiveIndex,
    resetActiveIndex,
    moveActiveIndex,
    getEnterSelectionIndex,
  };
};

export function useWorkspaceAutocompleteDismiss(
  regionRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
) {
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (!regionRef.current?.contains(target)) {
        onDismiss();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [onDismiss, regionRef]);
}

interface AutocompleteFocusBoundaryOptions {
  shouldSkipClose?: () => boolean;
  onFocusStateChange?: (isFocused: boolean) => void;
}

export function useAutocompleteFocusBoundary(
  regionRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  options?: AutocompleteFocusBoundaryOptions,
) {
  const focusBoundaryFrameRef = useRef<number | null>(null);
  const shouldSkipClose = options?.shouldSkipClose;
  const onFocusStateChange = options?.onFocusStateChange;

  const clearFocusBoundaryCheck = useCallback(() => {
    if (focusBoundaryFrameRef.current !== null) {
      window.cancelAnimationFrame(focusBoundaryFrameRef.current);
      focusBoundaryFrameRef.current = null;
    }
  }, []);

  useEffect(() => () => clearFocusBoundaryCheck(), [clearFocusBoundaryCheck]);

  const onFocusCapture = useCallback(() => {
    clearFocusBoundaryCheck();
    onFocusStateChange?.(true);
  }, [clearFocusBoundaryCheck, onFocusStateChange]);

  const onBlurCapture = useCallback(() => {
    clearFocusBoundaryCheck();
    focusBoundaryFrameRef.current = window.requestAnimationFrame(() => {
      focusBoundaryFrameRef.current = null;
      if (shouldSkipClose?.()) {
        return;
      }
      const nextIsFocused = Boolean(
        regionRef.current?.contains(document.activeElement),
      );
      onFocusStateChange?.(nextIsFocused);
      if (!nextIsFocused) {
        onClose();
      }
    });
  }, [
    clearFocusBoundaryCheck,
    onClose,
    onFocusStateChange,
    shouldSkipClose,
    regionRef,
  ]);

  return { onFocusCapture, onBlurCapture, clearFocusBoundaryCheck };
}

export function useWorkspaceSearchInputHandle(
  inputRef: RefObject<HTMLInputElement | null>,
  onFocusInput?: () => void,
) {
  return useCallback(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    if (document.activeElement !== input) {
      input.focus();
    }
    onFocusInput?.();
  }, [inputRef, onFocusInput]);
}

/**
 * TV paints the belt every animation frame, like desktop. The writes are transform-only on
 * already-composited tiles, so they are cheap; the old 48 ms (about 20 fps) cap made the wall
 * judder on Fire TV. The browser still drops frames by itself if the device falls behind.
 */
export const TV_DRIFT_FRAME_MS = 0;

export function shouldWriteDriftFrame(
  now: number,
  lastWrite: number,
  intervalMs: number,
): boolean {
  if (intervalMs <= 0) return true;
  return lastWrite === 0 || now - lastWrite >= intervalMs;
}
