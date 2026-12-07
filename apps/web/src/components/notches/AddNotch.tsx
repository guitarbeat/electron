import React, { useRef } from "react";
import { CornerDownLeft, X } from "lucide-react";
import { PixelNotchIcon } from "@/components/ui/PixelNotchIcons";
import { normalizeLibraryQuery } from "@/components/library/libraryUtils";
import { DynamicNotchBackdrop, NotchHintBar } from "./DynamicNotchPrimitives";
import type { AddNotchController } from "./useAddNotch";
import type { NotchMotionState } from "./useNotchMotion";

export interface AddNotchFormProps {
  controller: AddNotchController;
  motionState: NotchMotionState;
}

/**
 * Top-Right dynamic notch form for searching the catalog and adding movies/shows.
 */
export const AddNotchForm: React.FC<AddNotchFormProps> = ({
  controller,
  motionState,
}) => {
  const hostRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={hostRef}
      className={`y2k-search-form y2k-add-form y2k-symbol-control${controller.addExpanded ? " is-expanded" : ""}`}
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !controller.dropdownInteractionPendingRef.current
        ) {
          controller.setIsFocused(false);
          if (!controller.query && !controller.isBusy) {
            controller.setIsAddExpanded(false);
          }
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (controller.isBusy || !controller.hasQuery) return;
        controller.clearFocusBoundaryCheck();
        controller.hideAutocomplete();
        controller.handlePrimary();
      }}
    >
      <DynamicNotchBackdrop
        name="add"
        isOpen={controller.addExpanded}
        onOpen={controller.focusAddInput}
        onClose={controller.collapseAddNotch}
        hostRef={hostRef}
        motionState={motionState}
      />

      <div
        className={`y2k-search-capsule${controller.isFocused ? " is-focused" : ""}${controller.isLoading || controller.isBusy ? " is-loading" : ""}`}
      >
        <button
          ref={controller.addTriggerRef}
          type="button"
          className="y2k-symbol-control__trigger y2k-symbol-control__trigger--artwork"
          aria-label="Add a movie or show (Cmd+K)"
          title="Add a movie or show (Cmd/Ctrl+K)"
          data-notch-trigger="top"
          data-notch-tip="Add (⌘K)"
          aria-expanded={controller.addExpanded}
          aria-controls={controller.addInputId}
          onClick={controller.focusAddInput}
        >
          <PixelNotchIcon name="add" className="frame-command-art" />
          <span className="frame-command-label" aria-hidden="true">
            {controller.isBusy ? "Saving…" : "Add"}
          </span>
        </button>

        <div
          className="y2k-symbol-control__field"
          hidden={!controller.addExpanded}
        >
          <input
            id={controller.addInputId}
            ref={controller.inputRef}
            type="text"
            className="y2k-search-capsule__input"
            value={controller.query}
            onChange={(event) => {
              controller.setQuery(event.target.value);
              controller.setSelection(null);
              controller.setActionError(null);
              controller.setShowRecommend(false);
            }}
            placeholder="Add a movie or show..."
            aria-label="Search movies and shows to add"
            role="combobox"
            aria-expanded={controller.isOpen}
            aria-controls={controller.listId}
            aria-activedescendant={
              controller.isOpen && controller.activeIndex >= 0
                ? `${controller.listId}-option-${controller.activeIndex}`
                : undefined
            }
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            onFocus={() => {
              controller.setIsFocused(true);
              if (
                controller.trimmed.length >= 2 &&
                !(
                  controller.selection?.kind === "movie-result" &&
                  normalizeLibraryQuery(controller.selection.title) ===
                    controller.normalized
                )
              ) {
                controller.setIsMounted(true);
                controller.setIsOpen(true);
              }
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "ArrowDown") {
                if (controller.rows.length === 0) return;
                event.preventDefault();
                controller.setIsOpen(true);
                controller.moveActiveIndex("next", controller.rows.length);
                return;
              }
              if (event.key === "ArrowUp") {
                if (controller.rows.length === 0) return;
                event.preventDefault();
                controller.setIsOpen(true);
                controller.moveActiveIndex("previous", controller.rows.length);
                return;
              }
              if (event.key === "Escape") {
                event.preventDefault();
                controller.hideAutocomplete();
                controller.clearQuery();
                controller.setIsAddExpanded(false);
                controller.addTriggerRef.current?.focus();
                event.stopPropagation();
                return;
              }
              if (event.key === "Enter" && controller.isOpen) {
                const selectedIndex = controller.getEnterSelectionIndex(
                  controller.rows.length,
                );
                if (selectedIndex >= 0 && controller.rows[selectedIndex]) {
                  event.preventDefault();
                  void controller.selectRow(controller.rows[selectedIndex]);
                }
              }
            }}
          />

          {controller.hasQuery ? (
            <button
              type="button"
              className="y2k-search-capsule__clear"
              onClick={(event) => {
                event.stopPropagation();
                controller.clearQuery();
                window.requestAnimationFrame(() =>
                  controller.inputRef.current?.focus(),
                );
              }}
              aria-label="Clear title to add"
              title="Clear title"
            >
              <X size={13} strokeWidth={2.5} />
            </button>
          ) : (
            <kbd
              className="y2k-search-capsule__kbd"
              aria-hidden="true"
              title="Press Cmd/Ctrl+K to add"
            >
              ⌘K
            </kbd>
          )}

          {controller.hasQuery || controller.isBusy ? (
            <button
              type="submit"
              className="y2k-search-capsule__submit is-ready"
              disabled={controller.isBusy || !controller.hasQuery}
            >
              <span>
                {controller.isBusy ? "Saving…" : controller.primaryLabel}
              </span>
              <CornerDownLeft size={13} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {controller.addExpanded && !(controller.showPanel && controller.isOpen) ? (
        <NotchHintBar
          shouldReduceMotion={motionState.shouldReduceMotion}
          closeLabel="Close add movie menu"
          onClose={() => {
            controller.clearQuery();
            controller.collapseAddNotch();
            controller.addTriggerRef.current?.focus();
          }}
          status={
            controller.isBusy
              ? "Saving to watchlist…"
              : controller.hasQuery && controller.trimmed.length < 2
                ? "Type 1 more letter for matches, or press Enter"
                : controller.hasQuery
                  ? "Press Enter to add directly"
                  : controller.isGuest
                    ? "Suggest any movie or show"
                    : "Search catalog to pick, or type any title"
          }
        />
      ) : null}
    </form>
  );
};
