import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Gamepad2,
  LayoutGrid,
  Plus,
  Search,
  SlidersHorizontal,
  Unlink2,
  Users,
  X,
} from "lucide-react";
import {
  getNotchMemberStyleVars,
  getNotchSurfaceEdge,
  observeElementHeight,
  type NotchName,
} from "@/app/dynamicNotch";
import { useNotchContext } from "@/app/notchContextValue";
import { useSwipeToDismiss } from "@/hooks/ui/useSwipeToDismiss";
import { NotchSnapGuides } from "./NotchSnapGuides";

interface MultiNotchSlotMeta {
  label: string;
  summary: string;
  Icon: React.FC<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>;
}

const MULTI_NOTCH_SLOTS: Record<NotchName, MultiNotchSlotMeta> = {
  search: {
    label: "Search",
    summary: "Filter the movie wall by title, genre, or cast",
    Icon: Search,
  },
  activities: {
    label: "Activities",
    summary: "Games, matchmaker, and household messages",
    Icon: Gamepad2,
  },
  add: {
    label: "Add",
    summary: "Look up movies and add them to the wall",
    Icon: Plus,
  },
  settings: {
    label: "Settings",
    summary: "Sort, filter, view, and notch layout controls",
    Icon: SlidersHorizontal,
  },
  profiles: {
    label: "Profiles",
    summary: "Switch active household viewer or unlock PIN",
    Icon: Users,
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Unified expanded multi-notch container view and live proximity morph preview.
 *
 * 1. When two dynamic notches are dragged close together, renders a smooth
 *    morphing preview bay anchored to the target notch showing the combined
 *    multi-notch silhouette before release.
 * 2. When merged notches are expanded, renders either the Expanded Multi-Notch
 *    Container overview (with one-click Open / Detach / Ungroup controls) or
 *    a compact in-container switcher rail when a member panel is active.
 */
export const MultiNotchContainerView: React.FC = () => {
  const {
    activeNotch,
    dragState,
    expandedMultiNotchLeader,
    getNotchGroupMeta,
    openNotch,
    closeNotch,
    openMultiNotchContainer,
    closeMultiNotchContainer,
    unmergeNotch,
    ungroupNotches,
    motion: motionState,
  } = useNotchContext();

  const reducedMotion = Boolean(motionState.shouldReduceMotion);
  const overviewPanelRef = useRef<HTMLElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState(0);

  const activeGroupMeta = useMemo(() => {
    if (activeNotch) {
      const meta = getNotchGroupMeta(activeNotch);
      if (meta.isMerged && meta.members && meta.members.length >= 2) {
        return meta;
      }
    }
    if (expandedMultiNotchLeader) {
      const meta = getNotchGroupMeta(expandedMultiNotchLeader);
      if (meta.isMerged && meta.members && meta.members.length >= 2) {
        return meta;
      }
    }
    return null;
  }, [activeNotch, expandedMultiNotchLeader, getNotchGroupMeta]);

  const showOverview = Boolean(
    activeGroupMeta &&
      expandedMultiNotchLeader === activeGroupMeta.leader &&
      (!activeNotch || !activeGroupMeta.members?.includes(activeNotch)),
  );

  const showActiveSwitcher = Boolean(
    activeGroupMeta &&
      activeNotch &&
      activeGroupMeta.members?.includes(activeNotch),
  );

  useSwipeToDismiss({
    ref: overviewPanelRef,
    isOpen: showOverview,
    onDismiss: closeMultiNotchContainer,
  });

  // Publish exact overview panel height so the unified .dyn-notch--frame morphs smoothly around it
  useLayoutEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (!showOverview || !overviewPanelRef.current) {
      root.style.setProperty("--dyn-multi-h", "0px");
      setMeasuredHeight(0);
      return;
    }

    const node = overviewPanelRef.current;
    const disconnect = observeElementHeight(
      node,
      (next) => {
        setMeasuredHeight(next);
        root.style.setProperty("--dyn-multi-h", `${next}px`);
      },
      {
        observeMutations: true,
        measure: (el) => Math.ceil(el.getBoundingClientRect().height),
      },
    );

    return () => {
      disconnect();
      root.style.setProperty("--dyn-multi-h", "0px");
    };
  }, [showOverview, activeGroupMeta?.members?.length]);

  // Dismiss the Expanded Multi-Notch Overview on Escape or outside click (ignoring notch triggers)
  useEffect(() => {
    if (!showOverview || typeof document === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMultiNotchContainer();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (overviewPanelRef.current?.contains(target)) return;
      if (target.closest("[data-notch-slot]")) return;
      closeMultiNotchContainer();
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [closeMultiNotchContainer, showOverview]);

  // Compute live proximity morph preview geometry while dragging one notch near another
  const morphPreview = useMemo(() => {
    const approach = dragState?.mergeApproach ?? null;
    if (!dragState || !approach) return null;

    const targetMeta = getNotchGroupMeta(approach.target);
    const existingMembers: readonly NotchName[] =
      targetMeta.isMerged && targetMeta.members
        ? targetMeta.members
        : [approach.target];

    const previewMembers: NotchName[] =
      approach.side === "before"
        ? [dragState.notch, ...existingMembers]
        : [...existingMembers, dragState.notch];

    const vw =
      typeof window !== "undefined" && window.innerWidth > 0
        ? window.innerWidth
        : 1024;
    const vh =
      typeof window !== "undefined" && window.innerHeight > 0
        ? window.innerHeight
        : 768;

    const { targetRect, draggedRect } = approach;
    const expandedWidth = Math.min(
      vw - 24,
      Math.max(
        180,
        targetRect.width + Math.round(draggedRect.width * (0.65 + 0.35 * approach.closeness)) + 16,
      ),
    );
    const rawLeft =
      approach.side === "before"
        ? targetRect.left + targetRect.width - expandedWidth
        : targetRect.left;
    const left = clamp(rawLeft, 12, Math.max(12, vw - expandedWidth - 12));
    const isNearBottom = targetRect.top + targetRect.height / 2 > vh / 2;
    const previewHeight = 52;
    const top = isNearBottom
      ? clamp(targetRect.top - previewHeight - 10, 12, vh - previewHeight - 12)
      : clamp(targetRect.top + targetRect.height + 10, 12, vh - previewHeight - 12);

    return {
      dragged: dragState.notch,
      target: approach.target,
      side: approach.side,
      closeness: approach.closeness,
      locked: approach.locked,
      previewMembers,
      left,
      top,
      width: expandedWidth,
      placement: isNearBottom ? "above" : "below",
    };
  }, [dragState, getNotchGroupMeta]);

  const containerStyle = useMemo(() => {
    if (!activeGroupMeta) return undefined;
    return getNotchMemberStyleVars(activeGroupMeta, activeGroupMeta.leader);
  }, [activeGroupMeta]);

  const containerPos = activeGroupMeta?.position ?? null;
  const containerSurface = containerPos ? getNotchSurfaceEdge(containerPos) : "top";
  const members = activeGroupMeta?.members ?? [];

  const handleSwitcherKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    currentIndex: number,
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (currentIndex + delta + members.length) % members.length;
    const nextNotch = members[nextIndex];
    if (nextNotch) {
      openNotch(nextNotch);
    }
  };

  return (
    <>
      <NotchSnapGuides />
      <AnimatePresence>
        {morphPreview ? (
          <motion.div
            key={`morph-preview-${morphPreview.target}`}
            className="multi-notch-morph-preview"
            data-testid="multi-notch-morph-preview"
            data-merge-locked={morphPreview.locked ? "true" : "false"}
            data-merge-side={morphPreview.side}
            data-placement={morphPreview.placement}
            role="status"
            aria-live="polite"
            style={{
              left: `${morphPreview.left}px`,
              top: `${morphPreview.top}px`,
              width: `${morphPreview.width}px`,
              ["--morph-closeness" as string]: String(morphPreview.closeness),
            }}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    scale: 0.92,
                    y: morphPreview.placement === "above" ? 8 : -8,
                  }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : {
                    opacity: 1,
                    scale: morphPreview.locked ? 1 : 0.96 + morphPreview.closeness * 0.04,
                    y: 0,
                  }
            }
            exit={
              reducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    scale: 0.94,
                    y: morphPreview.placement === "above" ? 6 : -6,
                  }
            }
            transition={
              reducedMotion
                ? { duration: 0.12 }
                : { type: "spring", stiffness: 460, damping: 34, mass: 0.6 }
            }
          >
            <div className="multi-notch-morph-preview__slots">
              {morphPreview.previewMembers.map((memberId, index) => {
                const meta = MULTI_NOTCH_SLOTS[memberId];
                const Icon = meta.Icon;
                const isIncoming = memberId === morphPreview.dragged;
                return (
                  <React.Fragment key={memberId}>
                    {index > 0 ? (
                      <span
                        className="multi-notch-morph-preview__sep"
                        aria-hidden="true"
                      >
                        ·
                      </span>
                    ) : null}
                    <span
                      className={`multi-notch-morph-preview__item${isIncoming ? " is-incoming" : ""}`}
                    >
                      <Icon size={14} strokeWidth={2.2} aria-hidden={true} />
                      <span>{meta.label}</span>
                    </span>
                  </React.Fragment>
                );
              })}
            </div>
            <span className="multi-notch-morph-preview__cue">
              {morphPreview.locked ? "Release to combine" : "Drag closer"}
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {showOverview && activeGroupMeta && containerPos ? (
          <motion.div
            key={`multi-container-${activeGroupMeta.leader}`}
            className="multi-notch-container-anchor"
            data-notch-edge={containerPos.edge}
            data-notch-align={containerPos.align}
            data-notch-surface={containerSurface}
            data-notch-free={containerPos.free ? "true" : undefined}
            data-expanded={measuredHeight > 0 ? "true" : "false"}
            style={containerStyle as React.CSSProperties | undefined}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: containerPos.edge === "bottom" ? 10 : -10,
                    scale: 0.985,
                  }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: containerPos.edge === "bottom" ? 8 : -8,
                    scale: 0.985,
                  }
            }
            transition={
              reducedMotion
                ? { duration: 0.14 }
                : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
            }
          >
            <section
              ref={overviewPanelRef}
              className="multi-notch-container"
              data-testid="multi-notch-container"
              data-group-leader={activeGroupMeta.leader}
              role="dialog"
              aria-label="Combined notches container"
            >
              <header className="multi-notch-container__header" data-swipe-handle="">
                <div className="multi-notch-container__heading">
                  <h2 className="multi-notch-container__title">Combined Notches</h2>
                  <p className="multi-notch-container__trail">
                    {members.map((memberId, index) => (
                      <React.Fragment key={memberId}>
                        {index > 0 ? <span aria-hidden="true"> · </span> : null}
                        <span>{MULTI_NOTCH_SLOTS[memberId].label}</span>
                      </React.Fragment>
                    ))}
                  </p>
                </div>
                <div className="multi-notch-container__header-actions">
                  <button
                    type="button"
                    className="multi-notch-container__action"
                    onClick={() => ungroupNotches(activeGroupMeta.leader)}
                  >
                    <Unlink2 size={14} strokeWidth={2.1} aria-hidden={true} />
                    <span>Ungroup</span>
                  </button>
                  <button
                    type="button"
                    className="multi-notch-container__close"
                    aria-label="Close combined notches"
                    onClick={closeMultiNotchContainer}
                  >
                    <X size={16} strokeWidth={2.2} aria-hidden={true} />
                  </button>
                </div>
              </header>

              <div
                className="multi-notch-container__grid"
                data-count={members.length}
                role="list"
                aria-label="Merged notch modules"
              >
                {members.map((memberId) => {
                  const meta = MULTI_NOTCH_SLOTS[memberId];
                  const Icon = meta.Icon;
                  return (
                    <div
                      key={memberId}
                      className="multi-notch-container__slot"
                      data-slot={memberId}
                      role="listitem"
                    >
                      <div className="multi-notch-container__slot-head">
                        <span className="multi-notch-container__slot-name">
                          <Icon size={15} strokeWidth={2.2} aria-hidden={true} />
                          <span>{meta.label}</span>
                        </span>
                        <button
                          type="button"
                          className="multi-notch-container__detach"
                          aria-label={`Detach ${meta.label}`}
                          onClick={() => unmergeNotch(memberId)}
                        >
                          Detach
                        </button>
                      </div>
                      <p className="multi-notch-container__slot-summary">
                        {meta.summary}
                      </p>
                      <button
                        type="button"
                        className="multi-notch-container__open"
                        onClick={() => openNotch(memberId)}
                      >
                        <span>Open {meta.label}</span>
                        <ArrowUpRight size={14} strokeWidth={2.2} aria-hidden={true} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {showActiveSwitcher && activeGroupMeta && containerPos && activeNotch ? (
          <motion.div
            key={`multi-switcher-${activeGroupMeta.leader}`}
            className="multi-notch-switcher"
            data-testid="multi-notch-switcher"
            data-notch-edge={containerPos.edge}
            data-notch-align={containerPos.align}
            data-notch-surface={containerSurface}
            data-notch-free={containerPos.free ? "true" : undefined}
            style={containerStyle as React.CSSProperties | undefined}
            role="tablist"
            aria-label="Switch combined notch"
            onKeyDown={(event) => {
              const idx = members.indexOf(activeNotch);
              if (idx >= 0) handleSwitcherKeyDown(event, idx);
            }}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: containerPos.edge === "bottom" ? 6 : -6,
                  }
            }
            animate={{ opacity: 1, y: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: containerPos.edge === "bottom" ? 6 : -6,
                  }
            }
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {members.map((memberId) => {
              const meta = MULTI_NOTCH_SLOTS[memberId];
              const Icon = meta.Icon;
              const isSelected = activeNotch === memberId;
              return (
                <button
                  key={memberId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`multi-notch-switcher__tab${isSelected ? " is-active" : ""}`}
                  onClick={() => {
                    if (!isSelected) {
                      openNotch(memberId);
                    }
                  }}
                >
                  <Icon size={13} strokeWidth={2.2} aria-hidden={true} />
                  <span>{meta.label}</span>
                </button>
              );
            })}
            <span className="multi-notch-switcher__divider" aria-hidden="true" />
            <button
              type="button"
              className="multi-notch-switcher__util"
              aria-label="Combined notches overview"
              onClick={() => {
                closeNotch(activeNotch);
                openMultiNotchContainer(activeGroupMeta.leader);
              }}
            >
              <LayoutGrid size={13} strokeWidth={2.1} aria-hidden={true} />
              <span>All</span>
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
};
