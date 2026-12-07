/* eslint-disable react-refresh/only-export-components */
import type { CSSProperties, ReactNode } from "react";
import { lazyWithRetry } from "@/utils/lazyWithRetry";
import { LibraryWorkspace } from "@/components/movies/MoviesView";
import { WorkspaceFeatureSection } from "@/components/ui";
import { LazyBoundary } from "./ErrorBoundaries";
import { readInitialMainTab } from "./appRuntime";
import type { MainTab, QuizResult, User } from "@/shared/types";

export { lazyWithRetry };


/* eslint-disable react-refresh/only-export-components */
export const LibraryWorkspacePanel = LibraryWorkspace;

export const MessageBoardPanel = lazyWithRetry(() =>
  import("@/components/messages").then((m) => ({ default: m.MessageBoard })),
);
export const SpinSwipeGamePanel = lazyWithRetry(
  () => import("@/components/spin-match/SpinSwipeGame"),
);
export const SpinWheelGamePanel = lazyWithRetry(
  () => import("@/components/spin-wheel/SpinWheelGame"),
);
export const QuizEditorPanel = lazyWithRetry(() =>
  import("@/components/quiz").then((m) => ({ default: m.QuizEditor })),
);
export const QuizExperiencePanel = lazyWithRetry(() =>
  import("@/components/quiz").then((m) => ({ default: m.QuizExperience })),
);

let criticalPreloadPromise: Promise<void> | null = null;

/** Warm the active workspace tab chunk. */
export const preloadWorkspaceTab = (tab: MainTab): Promise<unknown> => {
  switch (tab) {
    case "messages":
      return import("@/components/messages");
    case "movies":
    default:
      return import("@/components/movies");
  }
};

/** Workspace shell is statically bundled in App.tsx for instant paint. */
export const preloadAppWorkspaceShell = (): Promise<unknown> =>
  Promise.resolve();

/**
 * Warm modules and critical API endpoints for first paint.
 * Preloads the workspace shell, active tab chunk, and initial session/movies state in parallel.
 */
export const preloadCriticalAppModules = (): Promise<void> => {
  if (criticalPreloadPromise) {
    return criticalPreloadPromise;
  }

  const tab = readInitialMainTab();
  const warmEndpoints = () => {
    if (typeof window === "undefined" || typeof fetch !== "function") {
      return Promise.resolve();
    }
    try {
      if (window.localStorage.getItem("useMockData") === "true") {
        return Promise.resolve();
      }
    } catch {
      // Ignore storage access errors
    }

    const fetchWithTimeout = (url: string) => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);
        return fetch(url, {
          method: "GET",
          credentials: "include",
          signal: controller.signal,
        })
          .finally(() => clearTimeout(timeoutId))
          .catch(() => undefined);
      } catch {
        return Promise.resolve();
      }
    };

    return Promise.allSettled([
      fetchWithTimeout("/api/session"),
      fetchWithTimeout(`/api/state/${tab === "messages" ? "messages" : "movies"}`),
    ]);
  };

  criticalPreloadPromise = Promise.allSettled([
    preloadAppWorkspaceShell(),
    preloadWorkspaceTab(tab),
    warmEndpoints(),
  ]).then(() => undefined);
  return criticalPreloadPromise;
};

export interface AppModalConfig {
  key: string;
  isOpen: boolean;
  onClose: () => void;
  title: string;
  ariaLabel: string;
  maxWidth: number;
  maxHeight: number;
  closeDisabled?: boolean;
  closeDisabledLabel?: string;
  content: ReactNode;
  contentStyle?: CSSProperties;
  isUnstyled?: boolean;
}

const scrollContentStyle: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
};

const uncontainedContentStyle: CSSProperties = {
  flex: 1,
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
  width: "100%",
  height: "100%",
};

const renderSuspended = (content: ReactNode, label: string) => (
  <LazyBoundary label={label}>{content}</LazyBoundary>
);

export interface BuildFeatureModalsParams {
  showMessages: boolean;
  showQuizEditor: boolean;
  showQuizExperience: boolean;
  showSpinMatch: boolean;
  quizCompleted: boolean;
  currentUser: User | null;
  setShowMessages: (open: boolean) => void;
  setShowQuizEditor: (open: boolean) => void;
  setShowQuizExperience: (open: boolean) => void;
  setShowSpinMatch: (open: boolean) => void;
  onQuizComplete: (outcome?: QuizResult) => void;
  onQuizRetake: () => void;
  onQuizEdit: () => void;
}

export function buildFeatureModals(
  params: BuildFeatureModalsParams,
): AppModalConfig[] {
  const {
    showMessages,
    showQuizEditor,
    showQuizExperience,
    showSpinMatch,
    quizCompleted,
    currentUser,
    setShowMessages,
    setShowQuizEditor,
    setShowQuizExperience,
    setShowSpinMatch,
    onQuizComplete,
    onQuizRetake,
    onQuizEdit,
  } = params;

  return [
    {
      key: "messages",
      title: "Messages · Conversation",
      isOpen: showMessages,
      onClose: () => setShowMessages(false),
      ariaLabel: "Shared messages",
      maxWidth: 820,
      maxHeight: 920,
      contentStyle: scrollContentStyle,
      content: renderSuspended(<MessageBoardPanel />, "Loading messages"),
    },
    {
      key: "quiz-experience",
      isOpen: showQuizExperience,
      onClose: () => setShowQuizExperience(false),
      title: "",
      ariaLabel: "Personality quiz",
      maxWidth: 960,
      maxHeight: 880,
      isUnstyled: true,
      contentStyle: uncontainedContentStyle,
      content: renderSuspended(
        <WorkspaceFeatureSection
          id="quiz-section"
          ariaLabel="Personality quiz"
          variant="embedded"
          bodyClassName="workspace-feature-section__body--quiz"
        >
          <QuizExperiencePanel
            currentUser={currentUser}
            quizCompleted={quizCompleted}
            onComplete={onQuizComplete}
            onRetake={onQuizRetake}
            onEdit={currentUser ? onQuizEdit : undefined}
          />
        </WorkspaceFeatureSection>,
        "Loading personality quiz",
      ),
    },
    {
      key: "quiz-editor",
      isOpen: showQuizEditor,
      onClose: () => setShowQuizEditor(false),
      title: "Quiz · Editor",
      ariaLabel: "Personality quiz editor",
      maxWidth: 1200,
      maxHeight: 900,
      content: renderSuspended(
        <QuizEditorPanel onClose={() => setShowQuizEditor(false)} />,
        "Loading quiz editor",
      ),
    },
    {
      key: "spin-match",
      isOpen: showSpinMatch,
      onClose: () => setShowSpinMatch(false),
      title: "",
      ariaLabel: "Matchmaker",
      maxWidth: 720,
      maxHeight: 900,
      isUnstyled: true,
      contentStyle: uncontainedContentStyle,
      content: renderSuspended(
        <SpinSwipeGamePanel />,
        "Loading matchmaker",
      ),
    },
  ];
}
