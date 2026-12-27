import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { TopFrameViewport, useTopFrame } from "@/app/TopFramePanels";
import {
  DOCK_NOTCH_REGISTRY,
  getNotchPanelStyleVars,
  getNotchSurfaceEdge,
  type NotchName,
} from "@/app/dynamicNotch";
import { useNotchContext } from "@/app/notchContextValue";
import { NavbarToastViewport } from "@/app/providerContexts";
import { MovieRecommendationComposer } from "@/components/movies/MovieRecommendationComposer";
import {
  ActivitiesNotch,
  AddNotchForm,
  ProfilesNotch,
  SearchNotch,
  SettingsNotch,
  useActivitiesNotch,
  useAddNotch,
  useNotchMotion,
} from "@/components/notches";
import { LibraryTopFramePanels } from "./LibraryTopFramePanels";
import { LibraryAddAutocompletePanel } from "./LibraryAddAutocompletePanel";

const WALL_LOCKED_CONTROLS = [
  ".y2k-library-search",
  ".y2k-add-form",
  ".y2k-command-dock__filters",
] as const;

export interface LibrarySearchHandle {
  focusSearchInput: () => void;
  focusAddInput: () => void;
}

export interface LibrarySearchProps {
  /** Renders the bottom-left Settings menu; receives the view, picker, and sound controls. */
  renderFilterSlot?: (settings: React.ReactNode) => React.ReactNode;
  viewSlot?: React.ReactNode;
  soundSlot?: React.ReactNode;
  badgeSlot?: React.ReactNode;
  dimSlot?: React.ReactNode;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  /** Titles left on the wall after the search, shown inside the expanded Search notch. */
  searchResultCount?: number;
  libraryCount?: number;
  /** Currently selected movie ID on the wall, triggering subtle dynamic notch entry/expand motion. */
  selectedMovieId?: string | null;
  onOpenMovie: (movieId: string) => void;
}

/**
 * Declarative command dock orchestrating the registered dynamic viewport frame notches
 * via unified `NotchContext` and `DOCK_NOTCH_REGISTRY`.
 */
const LibrarySearch = React.forwardRef<LibrarySearchHandle, LibrarySearchProps>(
  (
    {
      renderFilterSlot,
      viewSlot,
      soundSlot,
      badgeSlot,
      dimSlot,
      searchQuery,
      onSearchQueryChange,
      onOpenMovie,
      searchResultCount,
      libraryCount,
      selectedMovieId = null,
    },
    forwardedRef,
  ) => {
    const { modalOpen } = useTopFrame();
    const {
      activeNotch,
      expandedMultiNotchLeader,
      panelOrigin,
      collapseAll,
      getNotchGroupMeta,
    } = useNotchContext();
    const motionState = useNotchMotion(selectedMovieId);

    const [isSearchExpanded, setIsSearchExpanded] = useState(false);
    const [isSearchPinnedCollapsed, setIsSearchPinnedCollapsed] =
      useState(false);

    const searchInputRef = useRef<HTMLInputElement>(null);
    const autocompleteRegionRef = useRef<HTMLDivElement>(null);

    const activities = useActivitiesNotch(modalOpen);

    const add = useAddNotch({
      isSearchExpanded,
      onSearchExpandedChange: setIsSearchExpanded,
      onOpenMovie,
      autocompleteRegionRef,
    });

    const focusSearchInput = useCallback(() => {
      add.setIsAddExpanded(false);
      setIsSearchPinnedCollapsed(false);
      setIsSearchExpanded(true);
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      });
    }, [add]);

    const switchSearchToAdd = useCallback(
      (seedTitle: string) => {
        if (!add.seedFromSearch(seedTitle)) return;
        onSearchQueryChange("");
        setIsSearchPinnedCollapsed(false);
        setIsSearchExpanded(false);
      },
      [add, onSearchQueryChange],
    );

    useImperativeHandle(
      forwardedRef,
      () => ({ focusSearchInput, focusAddInput: add.focusAddInput }),
      [add.focusAddInput, focusSearchInput],
    );

    // Global keyboard shortcuts: "/" for Search, Cmd/Ctrl+K for Add
    useEffect(() => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.isComposing || modalOpen) return;
        if (document.querySelector(".guest-signin")) return;
        const target = event.target instanceof Element ? event.target : null;
        const editing = Boolean(
          target?.closest(
            'input, textarea, select, [contenteditable="true"], [role="textbox"]',
          ),
        );
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          event.key.toLowerCase() === "k"
        ) {
          event.preventDefault();
          add.focusAddInput();
        } else if (
          event.key === "/" &&
          !editing &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey
        ) {
          event.preventDefault();
          focusSearchInput();
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return () => document.removeEventListener("keydown", onKeyDown);
    }, [add, focusSearchInput, modalOpen]);

    // While the guest "Who's watching?" screen blocks the wall, the wall-only controls
    // (Search, Filters & Settings, Add) are inert, so their keyboard shortcuts stay quiet too.
    useEffect(() => {
      let lastLocked: boolean | null = null;
      const sync = () => {
        const locked = Boolean(document.querySelector(".guest-signin"));
        if (!locked && lastLocked === false) return;
        lastLocked = locked;
        for (const selector of WALL_LOCKED_CONTROLS) {
          document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
            if (locked) {
              if (!el.hasAttribute("data-wall-locked")) {
                el.setAttribute("inert", "");
                el.setAttribute("data-wall-locked", "true");
              }
            } else if (el.hasAttribute("data-wall-locked")) {
              el.removeAttribute("inert");
              el.removeAttribute("data-wall-locked");
            }
          });
        }
      };
      sync();
      const observer = new MutationObserver(sync);
      observer.observe(document.body, { childList: true, subtree: true });
      return () => {
        observer.disconnect();
        for (const selector of WALL_LOCKED_CONTROLS) {
          document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
            if (el.hasAttribute("data-wall-locked")) {
              el.removeAttribute("inert");
              el.removeAttribute("data-wall-locked");
            }
          });
        }
      };
    }, []);

    const activePanelOrigin = activities.activePanel
      ? activities.activePanel
      : add.isOpen
        ? "add"
        : panelOrigin;

    const panelOwnerNotch: NotchName =
      activePanelOrigin === "add"
        ? "add"
        : activePanelOrigin === "filters"
          ? "settings"
          : "activities";
    const panelGroupMeta = getNotchGroupMeta(panelOwnerNotch);
    const panelPos = panelGroupMeta.position;
    const panelSurface = getNotchSurfaceEdge(panelPos);
    const panelStyle = getNotchPanelStyleVars(panelGroupMeta);

    const renderDockSlot = (id: NotchName): React.ReactNode => {
      switch (id) {
        case "search":
          return (
            <SearchNotch
              key={id}
              searchQuery={searchQuery}
              onSearchQueryChange={onSearchQueryChange}
              searchResultCount={searchResultCount}
              libraryCount={libraryCount}
              movies={add.movies}
              isExpanded={isSearchExpanded}
              isAddExpanded={add.isAddExpanded}
              isPinnedCollapsed={isSearchPinnedCollapsed}
              onExpandedChange={setIsSearchExpanded}
              onPinnedCollapsedChange={setIsSearchPinnedCollapsed}
              onFocusSearch={focusSearchInput}
              onSwitchToAdd={switchSearchToAdd}
              inputRef={searchInputRef}
            />
          );
        case "add":
          return <AddNotchForm key={id} controller={add} />;
        case "settings":
          return renderFilterSlot ? (
            <React.Fragment key={id}>
              <div className="y2k-command-dock__divider" aria-hidden="true" />
              <SettingsNotch
                renderFilterSlot={renderFilterSlot}
                viewSlot={viewSlot}
                soundSlot={soundSlot}
                badgeSlot={badgeSlot}
                dimSlot={dimSlot}
                onHostPointerDown={() => {
                  if (add.isOpen) add.hideAutocomplete();
                }}
                onBeforeTriggerPointerDown={() => {
                  if (activities.isAnyOpen) activities.closeAll();
                }}
              />
            </React.Fragment>
          ) : null;
        case "activities":
          return renderFilterSlot ? (
            <ActivitiesNotch key={id} controller={activities} />
          ) : null;
        default:
          return null;
      }
    };

    const commandDock = (
      <div
        className="workspace-search__stage curved-library-search y2k-command-dock"
        data-panel-origin={activePanelOrigin}
        data-panel-owner={panelOwnerNotch}
        data-panel-edge={panelPos.edge}
        data-panel-align={panelPos.align}
        data-panel-surface={panelSurface}
        data-panel-free={panelPos.free ? "true" : undefined}
        data-panel-merged={panelGroupMeta.isMerged ? "true" : undefined}
        data-active-notch={activeNotch ?? undefined}
        style={panelStyle as React.CSSProperties | undefined}
        role="navigation"
        aria-label="Movie controls"
      >
        <div
          ref={autocompleteRegionRef}
          className={`curved-library-search__boundary y2k-command-dock__boundary${add.showPanel && add.isOpen ? " is-autocomplete-active" : ""}${add.isFocused ? " is-focused" : ""}`}
          onFocusCapture={add.onFocusCapture}
          onBlurCapture={add.onBlurCapture}
        >
          <div className="y2k-command-dock__bar" inert={modalOpen}>
            {DOCK_NOTCH_REGISTRY.map((entry) => renderDockSlot(entry.id))}
            <NavbarToastViewport />
          </div>

          <TopFrameViewport />

          <LibraryTopFramePanels
            gamesOpen={activities.gamesOpen}
            pickerOpen={activities.pickerOpen}
            messagesOpen={activities.messagesOpen}
            onSelectGames={activities.selectGames}
            onSelectPicker={activities.selectPicker}
            onSelectMessages={activities.selectMessages}
            onCloseGames={activities.closeGames}
            onClosePicker={activities.closePicker}
            onCloseMessages={activities.closeMessages}
            onLaunchGame={activities.launchGame}
            onSwitchToSettings={activities.switchToSettings}
          />

          <LibraryAddAutocompletePanel
            listId={add.listId}
            trimmed={add.trimmed}
            hasQuery={add.hasQuery}
            isBusy={add.isBusy}
            isGuest={add.isGuest}
            isOpen={add.isOpen}
            showPanel={add.showPanel}
            addExpanded={add.addExpanded}
            isLoading={add.isLoading}
            fetchError={add.fetchError}
            submitKind={add.submitKind}
            currentUser={add.currentUser}
            selection={add.selection}
            rows={add.rows}
            groupedRows={add.groupedRows}
            activeIndex={add.activeIndex}
            catalogRatings={add.catalogRatings}
            shouldReduceMotion={motionState.shouldReduceMotion}
            onClearSelection={() => {
              add.setSelection(null);
              window.requestAnimationFrame(() => {
                add.inputRef.current?.focus();
                add.inputRef.current?.select();
              });
            }}
            onOpenRecommend={() => {
              add.hideAutocomplete();
              add.setShowRecommend(true);
            }}
            onCloseAddMenu={() => {
              add.clearQuery();
              add.collapseAddNotch();
              add.addTriggerRef.current?.focus();
            }}
            onDropdownPointerDown={add.markDropdownInteractionPending}
            onSelectRow={add.selectRow}
            onHoverRow={add.setActiveIndex}
          />
        </div>

        {add.actionError ? (
          <div className="workspace-search__error" role="alert">
            <span className="workspace-search__error-dot" aria-hidden="true" />
            <span>{add.actionError}</span>
          </div>
        ) : null}
      </div>
    );

    return (
      <>
        {typeof document !== "undefined"
          ? createPortal(
              <>
                <div
                  className="dyn-notch-scrim"
                  data-notch-scrim={
                    activeNotch || expandedMultiNotchLeader ? "true" : "false"
                  }
                  aria-hidden="true"
                  onClick={collapseAll}
                />
                {commandDock}
                <ProfilesNotch modalOpen={modalOpen} />
              </>,
              document.body,
            )
          : (
              <>
                {commandDock}
                <ProfilesNotch modalOpen={modalOpen} />
              </>
            )}

        {add.showRecommend && add.currentUser && add.hasQuery ? (
          <MovieRecommendationComposer
            currentUser={add.currentUser}
            movieTitle={
              add.selection?.kind === "movie-result"
                ? add.selection.title
                : add.trimmed
            }
            guestName={add.guestName}
            reason={add.recommendReason}
            error={add.actionError}
            isSubmitting={add.isBusy}
            onGuestNameChange={add.setGuestName}
            onReasonChange={add.setRecommendReason}
            onSubmit={add.handleRecommend}
            onCancel={() => {
              add.setShowRecommend(false);
              add.setRecommendReason("");
            }}
          />
        ) : null}
      </>
    );
  },
);

LibrarySearch.displayName = "LibrarySearch";

export default LibrarySearch;
