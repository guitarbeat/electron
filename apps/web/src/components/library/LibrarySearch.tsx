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
  collapseAllNotches,
  NOTCH_EVENTS,
  type NotchName,
} from "@/app/dynamicNotch";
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

type PanelOrigin = "games" | "picker" | "messages" | "add" | "filters";

/**
 * Orchestrates the five dynamic viewport frame notches (Search, Add, Activities,
 * Settings, Profiles) and their shared top-frame portal panels.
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
    const motionState = useNotchMotion(selectedMovieId);

    const [isSearchExpanded, setIsSearchExpanded] = useState(false);
    const [isSearchPinnedCollapsed, setIsSearchPinnedCollapsed] =
      useState(false);
    const [latchedPanelOrigin, setLatchedPanelOrigin] =
      useState<PanelOrigin>("filters");

    const searchInputRef = useRef<HTMLInputElement>(null);
    const autocompleteRegionRef = useRef<HTMLDivElement>(null);

    const handleActivitiesTabSwitch = useCallback(
      (direction: 1 | -1) => {
        motionState.triggerTabSwitchPulse("activities", direction);
      },
      [motionState],
    );

    const activities = useActivitiesNotch(modalOpen, handleActivitiesTabSwitch);

    const add = useAddNotch({
      isSearchExpanded,
      onSearchExpandedChange: setIsSearchExpanded,
      onOpenMovie,
      onMovieSelectedPulse: motionState.triggerMovieSelectPulse,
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

    // Keep panel origin latched while the active panel fades out during collapse
    useEffect(() => {
      const handleNotchExpand = (event: Event) => {
        const name = (event as CustomEvent<NotchName>).detail;
        if (name === "settings") setLatchedPanelOrigin("filters");
        else if (name === "add") setLatchedPanelOrigin("add");
      };
      window.addEventListener(NOTCH_EVENTS.expand, handleNotchExpand);
      return () => {
        window.removeEventListener(NOTCH_EVENTS.expand, handleNotchExpand);
      };
    }, []);

    useEffect(() => {
      if (activities.activePanel) {
        setLatchedPanelOrigin(activities.activePanel);
      } else if (add.isOpen) {
        setLatchedPanelOrigin("add");
      }
    }, [activities.activePanel, add.isOpen]);

    // Global keyboard shortcuts: "/" for Search, Cmd/Ctrl+K for Add
    useEffect(() => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.isComposing || modalOpen) return;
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

    const activePanelOrigin: PanelOrigin = activities.activePanel
      ? activities.activePanel
      : add.isOpen
        ? "add"
        : latchedPanelOrigin;

    const commandDock = (
      <div
        className="workspace-search__stage curved-library-search y2k-command-dock"
        data-panel-origin={activePanelOrigin}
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
            <SearchNotch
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
              motionState={motionState}
            />

            <AddNotchForm controller={add} motionState={motionState} />

            {renderFilterSlot ? (
              <>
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
                  motionState={motionState}
                />

                <ActivitiesNotch
                  controller={activities}
                  motionState={motionState}
                />
              </>
            ) : null}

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
                  aria-hidden="true"
                  onClick={collapseAllNotches}
                />
                {commandDock}
                <ProfilesNotch
                  modalOpen={modalOpen}
                  motionState={motionState}
                />
              </>,
              document.body,
            )
          : commandDock}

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
