import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  APP_VIEW_STATE_KEY,
  readHashLaunchGame,
  readInitialAppViewState,
  readQuizCompletionState,
  stripLaunchUrlShortcuts,
  writeQuizCompletionState,
  writeUserQuizOutcome,
  type StoredAppViewState,
} from "@/app/appRuntime";
import {
  createWorkspaceTabVariants,
  getWorkspaceTabKey,
} from "@/app/workspaceTransition";
import { buildFeatureModals } from "@/app/featureModals";
import type { QuizResult } from "@/shared/types";
import { useUser, useViewport } from "@/app/providerContexts";
import { AppProviders, ThemeProvider } from "@/app/providers";
import WorkspaceErrorBoundary, { GlobalErrorBoundary } from "@/app/ErrorBoundaries";
import {
  useAppTabNavigation,
  useMediaQuery,
  usePwaRuntime,
  useTvSpatialNavigation,
} from "@/hooks";
import {
  MinigameModal,
  ProfilePinPanel,
  WorkspaceTabFallback,
  ViewportFrame,
  Vignette,
} from "@/components/ui";
import AppWorkspaceShell, { type TogglePanel } from "@/app/AppWorkspaceShell";
import {
  isLibraryWorkspaceTab,
  libraryWorkspaceStackClass,
} from "@/utils/browser";
import { writeStoredString } from "@/utils/core";
import "./globals.css";
import "./component-styles.css";

const modalBodyStyle = {
  flex: 1,
  overflowY: "auto",
} satisfies React.CSSProperties;

/** Return focus to the Games button (falling back to Settings) when a game modal closes. */
const focusGamesTrigger = () => {
  window.requestAnimationFrame(() => {
    const target =
      document.querySelector<HTMLElement>(".y2k-command-dock__activities .frame-games-trigger") ??
      document.querySelector<HTMLElement>('.y2k-command-dock__filters [data-notch-trigger="bottom"]');
    target?.focus({ preventScroll: true });
  });
};

const App: React.FC = () => {
  const { currentUser } = useUser();
  usePwaRuntime();
  const { isMobile, isTv } = useViewport();
  useTvSpatialNavigation(isTv);

  const prefersReducedMotion = useMediaQuery(
    "(prefers-reduced-motion: reduce)",
  );
  const motionReduced = useReducedMotion();
  const shouldReduceMotion = Boolean(prefersReducedMotion || motionReduced);

  const initialViewState = useMemo(() => readInitialAppViewState(), []);
  const { activeTab, tabDirection } = useAppTabNavigation({
    initialTab: initialViewState.activeTab,
    prefersReducedMotion: shouldReduceMotion,
    isMobile,
  });
  const workspaceTabKey = getWorkspaceTabKey(activeTab);
  const workspaceTabVariants = useMemo(
    () =>
      createWorkspaceTabVariants({
        reducedMotion: shouldReduceMotion,
        isMobile,
      }),
    [isMobile, shouldReduceMotion],
  );
  const focusWorkspaceMain = useCallback(() => {
    window.requestAnimationFrame(() => {
      document
        .getElementById("main-content")
        ?.focus({ preventScroll: true });
    });
  }, []);
  const [openPanels, setOpenPanels] = useState<Set<TogglePanel>>(() => {
    const next = new Set<TogglePanel>();
    if (initialViewState.showMessages) next.add("messages");
    return next;
  });

  const [quizCompleted, setQuizCompleted] = useState<boolean>(() =>
    readQuizCompletionState(currentUser),
  );
  const [showQuizExperience, setShowQuizExperience] = useState(
    () => initialViewState.initialGame === "quiz",
  );
  const [showQuizEditor, setShowQuizEditor] = useState(false);
  const [showSpinMatch, setShowSpinMatch] = useState(
    () => initialViewState.initialGame === "matchmaker",
  );

  useEffect(() => {
    setQuizCompleted(readQuizCompletionState(currentUser));
  }, [currentUser]);

  const updateQuizCompletion = useCallback(
    (completed: boolean, outcome?: QuizResult | null) => {
      setQuizCompleted(completed);
      writeQuizCompletionState(currentUser, completed);
      if (completed && outcome) {
        writeUserQuizOutcome(currentUser, outcome);
      } else if (!completed) {
        writeUserQuizOutcome(currentUser, null);
      }
    },
    [currentUser],
  );

  // Open game modals from the Games menu, legacy Settings event, or deep links.
  useEffect(() => {
    const handleOpenQuiz = () => {
      setShowSpinMatch(false);
      setShowQuizExperience(true);
    };
    const handleOpenMatchmaker = () => {
      setShowQuizExperience(false);
      setShowQuizEditor(false);
      setShowSpinMatch(true);
    };
    const handleHashGame = () => {
      const game = readHashLaunchGame();
      if (game === "quiz") handleOpenQuiz();
      else if (game === "matchmaker") handleOpenMatchmaker();
      else if (game === "spin") {
        window.dispatchEvent(new CustomEvent("open-picker-experience"));
      }
    };
    window.addEventListener("open-quiz-experience", handleOpenQuiz);
    window.addEventListener("open-matchmaker-experience", handleOpenMatchmaker);
    window.addEventListener("open-spin-experience", handleOpenMatchmaker);
    window.addEventListener("hashchange", handleHashGame);
    return () => {
      window.removeEventListener("open-quiz-experience", handleOpenQuiz);
      window.removeEventListener("open-matchmaker-experience", handleOpenMatchmaker);
      window.removeEventListener("open-spin-experience", handleOpenMatchmaker);
      window.removeEventListener("hashchange", handleHashGame);
    };
  }, []);

  useEffect(() => {
    if (initialViewState.initialGame !== "spin") return;
    const frameId = window.requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("open-picker-experience"));
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [initialViewState.initialGame]);

  const setQuizExperienceOpen = useCallback((open: boolean) => {
    setShowQuizExperience(open);
    if (!open) focusGamesTrigger();
  }, []);
  const setQuizEditorOpen = useCallback((open: boolean) => {
    setShowQuizEditor(open);
    if (!open) focusGamesTrigger();
  }, []);
  const setSpinMatchOpen = useCallback((open: boolean) => {
    setShowSpinMatch(open);
    if (!open) focusGamesTrigger();
  }, []);

  const featureModals = useMemo(
    () =>
      buildFeatureModals({
        showMessages: false,
        showQuizEditor,
        showQuizExperience,
        showSpinMatch,
        quizCompleted,
        currentUser,
        setShowMessages: () => {},
        setShowQuizEditor: setQuizEditorOpen,
        setShowQuizExperience: setQuizExperienceOpen,
        setShowSpinMatch: setSpinMatchOpen,
        onQuizComplete: (outcome?: QuizResult) => updateQuizCompletion(true, outcome),
        onQuizRetake: () => updateQuizCompletion(false, null),
        onQuizEdit: () => {
          setShowQuizExperience(false);
          setShowQuizEditor(true);
        },
      }).filter((modal) => modal.key.startsWith("quiz") || modal.key === "spin-match"),
    [currentUser, quizCompleted, setQuizEditorOpen, setQuizExperienceOpen, setSpinMatchOpen, showQuizEditor, showQuizExperience, showSpinMatch, updateQuizCompletion],
  );

  const togglePanel = useCallback((panel: TogglePanel) => {
    setOpenPanels((prev) => {
      const next = new Set(prev);
      if (next.has(panel)) {
        next.delete(panel);
      } else {
        next.add(panel);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    stripLaunchUrlShortcuts();
  }, []);

  useEffect(() => {
    writeStoredString(
      APP_VIEW_STATE_KEY,
      JSON.stringify({
        activeTab,
      } satisfies StoredAppViewState),
    );
  }, [activeTab]);

  useEffect(() => {
    const handleOpenChat = () => {
      setOpenPanels((prev) => {
        const next = new Set(prev);
        next.add("messages");
        return next;
      });
      window.setTimeout(() => {
        const input = document.querySelector<HTMLTextAreaElement | HTMLInputElement>(
          "#floating-chat-panel textarea, #floating-chat-panel input"
        );
        input?.focus();
      }, 120);
    };
    const handleToggleChat = () => {
      togglePanel("messages");
    };
    window.addEventListener("open-chat-experience", handleOpenChat);
    window.addEventListener("open-messages-experience", handleOpenChat);
    window.addEventListener("toggle-chat-panel", handleToggleChat);
    return () => {
      window.removeEventListener("open-chat-experience", handleOpenChat);
      window.removeEventListener("open-messages-experience", handleOpenChat);
      window.removeEventListener("toggle-chat-panel", handleToggleChat);
    };
  }, [togglePanel]);

  return (
    <ThemeProvider themeName="movies">
      <div
        className={`app-shell app-shell--viewport bg-main${isMobile ? " app-shell--mobile" : ""}`}
      >
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>

        {/* Viewport Frame with signature round border edge */}
        <ViewportFrame />

        {/* Vignette edge lighting from woods.engineer */}
        <Vignette top bottom left right />

        <div className="app-shell__canvas app-shell__canvas--main app-shell__canvas--with-rail">
          <div
            className={`app-workspace-stack ${libraryWorkspaceStackClass(activeTab)}`}
          >
            <AnimatePresence
              mode="wait"
              custom={tabDirection}
              initial={false}
              onExitComplete={focusWorkspaceMain}
            >
              <motion.div
                key={workspaceTabKey}
                custom={tabDirection}
                variants={workspaceTabVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className={`app-tab-shell ${isLibraryWorkspaceTab(activeTab) ? "app-tab-shell--movies" : `app-tab-shell--${activeTab}`} workspace-unified-shell`}
              >
                <WorkspaceErrorBoundary resetKey={activeTab}>
                  <React.Suspense
                    fallback={<WorkspaceTabFallback tab={activeTab} />}
                  >
                    <AppWorkspaceShell
                      activeTab={activeTab}
                      openPanels={openPanels}
                      onTogglePanel={togglePanel}
                    />
                  </React.Suspense>
                </WorkspaceErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {featureModals.map((modal) => (
          <MinigameModal
            key={modal.key}
            isOpen={modal.isOpen}
            onClose={modal.onClose}
            title={modal.title}
            ariaLabel={modal.ariaLabel}
            maxWidth={modal.maxWidth}
            maxHeight={modal.maxHeight}
            closeDisabled={modal.closeDisabled}
            closeDisabledLabel={modal.closeDisabledLabel}
            isUnstyled={modal.isUnstyled}
          >
            <div style={modal.contentStyle ?? modalBodyStyle}>
              {modal.isOpen ? modal.content : null}
            </div>
          </MinigameModal>
        ))}

        <ProfilePinPanel />
      </div>
    </ThemeProvider>
  );
};

const AppWithProviders: React.FC = () => (
  <GlobalErrorBoundary
    moduleName="AppProviders"
    fallbackTitle="PROVIDER INITIALIZATION FAULT"
    fallbackDescription="A critical error occurred while mounting the workspace context providers."
  >
    <AppProviders>
      <App />
    </AppProviders>
  </GlobalErrorBoundary>
);

export default AppWithProviders;
