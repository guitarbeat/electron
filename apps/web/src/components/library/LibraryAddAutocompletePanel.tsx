import React from "react";
import { motion } from "motion/react";
import { TopFramePanel } from "@/app/TopFramePanels";
import {
  Button,
  WorkspaceSearchActions,
  WorkspaceAutocompleteCopy,
  WorkspaceAutocompleteGroup,
  WorkspaceAutocompleteLoading,
  WorkspaceAutocompleteOption,
  WorkspaceAutocompletePanel,
  WorkspaceAutocompletePoster,
  WorkspaceAutocompleteStatus,
} from "@/components/ui";
import { PlusIcon } from "@/common/Icons";
import type { User } from "@/shared/types";
import {
  libraryAutocompleteGroupLabel,
  type LibraryAutocompleteRow,
  type LibrarySelection,
  type LibrarySubmitKind,
} from "./libraryUtils";

export interface LibraryAddAutocompletePanelProps {
  listId: string;
  trimmed: string;
  hasQuery: boolean;
  isBusy: boolean;
  isGuest: boolean;
  isOpen: boolean;
  showPanel: boolean;
  addExpanded: boolean;
  isLoading: boolean;
  fetchError: string | null;
  submitKind: LibrarySubmitKind;
  currentUser: User | null;
  selection: LibrarySelection | null;
  rows: LibraryAutocompleteRow[];
  groupedRows: Array<{
    group: LibraryAutocompleteRow["group"];
    rows: LibraryAutocompleteRow[];
  }>;
  activeIndex: number;
  catalogRatings: Record<string, string>;
  shouldReduceMotion: boolean | null;
  onClearSelection: () => void;
  onOpenRecommend: () => void;
  onCloseAddMenu: () => void;
  onDropdownPointerDown: () => void;
  onSelectRow: (row: LibraryAutocompleteRow) => void;
  onHoverRow: (index: number) => void;
}

export const LibraryAddAutocompletePanel: React.FC<
  LibraryAddAutocompletePanelProps
> = ({
  listId,
  trimmed,
  hasQuery,
  isBusy,
  isGuest,
  isOpen,
  showPanel,
  addExpanded,
  isLoading,
  fetchError,
  submitKind,
  currentUser,
  selection,
  rows,
  groupedRows,
  activeIndex,
  catalogRatings,
  shouldReduceMotion,
  onClearSelection,
  onOpenRecommend,
  onCloseAddMenu,
  onDropdownPointerDown,
  onSelectRow,
  onHoverRow,
}) => (
  <>
    {selection?.kind === "movie-result" ||
    (hasQuery && submitKind === "movie" && currentUser) ||
    (addExpanded && showPanel && isOpen) ? (
      <motion.div
        className="y2k-command-dock__subbar"
        initial={
          shouldReduceMotion
            ? { opacity: 0 }
            : { opacity: 0, y: -10, scaleY: 0.9, scaleX: 0.96 }
        }
        animate={{ opacity: 1, y: 0, scaleY: 1, scaleX: 1 }}
        transition={{
          type: "spring",
          stiffness: 420,
          damping: 28,
          mass: 0.65,
        }}
      >
        {selection?.kind === "movie-result" ? (
          <motion.div
            key={selection.imdbID ?? selection.title}
            className="curved-library-search__selection"
            role="status"
            aria-live="polite"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -6, scale: 0.94 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 440, damping: 26 }}
          >
            <span>
              <span aria-hidden="true">✓</span> Selected{" "}
              <strong>{selection.title}</strong>
            </span>
            <button type="button" onClick={onClearSelection}>
              Change
            </button>
          </motion.div>
        ) : null}

        {hasQuery && submitKind === "movie" && currentUser ? (
          <WorkspaceSearchActions className="curved-library-search__secondary-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              leftIcon={<PlusIcon />}
              onClick={onOpenRecommend}
            >
              Recommend
            </Button>
          </WorkspaceSearchActions>
        ) : null}

        {addExpanded && showPanel && isOpen ? (
          <button
            type="button"
            className="dyn-notch-hint__close"
            aria-label="Close add movie menu"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onCloseAddMenu}
          >
            <span>Close</span>
            <kbd aria-hidden="true">Esc</kbd>
          </button>
        ) : null}
      </motion.div>
    ) : null}

    {showPanel && isOpen ? (
      <TopFramePanel name="add">
        <WorkspaceAutocompletePanel
          id={listId}
          isOpen={isOpen}
          ariaLabel="Movie and show suggestions"
          onPointerDown={onDropdownPointerDown}
        >
          {isLoading ? <WorkspaceAutocompleteLoading /> : null}
          {fetchError ? (
            <WorkspaceAutocompleteStatus role="alert">
              {fetchError}
            </WorkspaceAutocompleteStatus>
          ) : null}
          {!isLoading &&
          rows.length === 0 &&
          !fetchError &&
          trimmed.length >= 2 ? (
            <WorkspaceAutocompleteStatus>
              No catalog matches for &ldquo;{trimmed}&rdquo; — press Enter to
              add it directly.
            </WorkspaceAutocompleteStatus>
          ) : null}
          {!isLoading
            ? groupedRows.map((group) => (
                <React.Fragment key={group.group}>
                  <WorkspaceAutocompleteGroup>
                    {libraryAutocompleteGroupLabel(group.group)} (
                    {group.rows.length})
                  </WorkspaceAutocompleteGroup>
                  {group.rows.map((row) => {
                    const index = rows.indexOf(row);
                    const rowActionLabel =
                      row.selection.kind === "movie-result"
                        ? isGuest
                          ? "Suggest"
                          : "Add"
                        : row.actionLabel;
                    return (
                      <WorkspaceAutocompleteOption
                        key={row.id}
                        id={`${listId}-option-${index}`}
                        isActive={index === activeIndex}
                        actionLabel={rowActionLabel}
                        onSelect={() => onSelectRow(row)}
                        onHover={() => onHoverRow(index)}
                      >
                        {row.posterUrl || !row.icon ? (
                          <WorkspaceAutocompletePoster
                            src={row.posterUrl}
                            fallbackLetter={row.title.charAt(0).toUpperCase()}
                          />
                        ) : (
                          <span
                            className="workspace-search__autocomplete-poster"
                            aria-hidden
                          >
                            {row.icon}
                          </span>
                        )}
                        <WorkspaceAutocompleteCopy
                          title={row.title}
                          meta={
                            row.selection.kind === "movie-result" &&
                            row.selection.imdbID &&
                            catalogRatings[row.selection.imdbID]
                              ? `${row.meta} • IMDb ${catalogRatings[row.selection.imdbID]}`
                              : row.meta
                          }
                        />
                      </WorkspaceAutocompleteOption>
                    );
                  })}
                </React.Fragment>
              ))
            : null}
        </WorkspaceAutocompletePanel>
      </TopFramePanel>
    ) : null}
  </>
);
