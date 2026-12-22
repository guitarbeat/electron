import { createContext, useContext, useEffect, useRef } from "react";
import {
  DEFAULT_NOTCH_POSITIONS,
  NOTCH_CONFIG,
  NOTCH_REGISTRY,
  announceNotchExpand,
  announceNotchTabChange,
  collapseAllNotches,
  getNotchGroupMeta as resolveNotchGroupMeta,
  type NotchAnchorId,
  type NotchGroupMeta,
  type NotchGroupsList,
  type NotchMergeProximity,
  type NotchMetadata,
  type NotchName,
  type NotchPanelOrigin,
  type NotchPosition,
  type NotchPositionsMap,
} from "./dynamicNotch";

export interface NotchRepositionDragState {
  notch: NotchName;
  hoverAnchor: NotchAnchorId;
  mergeTarget: NotchName | null;
  mergeApproach: NotchMergeProximity | null;
}

export interface TabSwitchPulse {
  notch: NotchName | "";
  seq: number;
  direction: 1 | -1;
}

export interface NotchSlotHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onToggle?: () => void;
}

export interface NotchMotionState {
  shouldReduceMotion: boolean | null;
  movieSelectPulse: number;
  tabSwitchPulse: TabSwitchPulse;
  triggerMovieSelectPulse: () => void;
  triggerTabSwitchPulse: (notch: NotchName, direction: 1 | -1) => void;
  getNotchMotionProps: (name: NotchName) => Record<string, unknown>;
}

export interface NotchContextValue {
  /** Ordered declarative notch registry. */
  registry: readonly NotchMetadata[];
  /** Live viewport positions (`edge` + `align` + optional free coords) for each notch. */
  positions: Readonly<NotchPositionsMap>;
  /** Ordered list of merged notch groups (each >= 2 members). */
  groups: NotchGroupsList;
  /** Whether any notch has been moved or merged away from its default layout. */
  hasCustomPositions: boolean;
  /** Active drag-to-reposition preview state, or null when idle. */
  dragState: NotchRepositionDragState | null;
  /** Looks up the live effective position (respecting merged group leader) for a notch ID. */
  getNotchPosition: (name: NotchName) => NotchPosition;
  /** Looks up full merged-group metadata (members, leader, index, effective position) for a notch ID. */
  getNotchGroupMeta: (name: NotchName) => NotchGroupMeta;
  /** Moves a notch to a perimeter anchor slot (swapping if occupied) and persists the layout. */
  moveNotch: (name: NotchName, targetAnchor: NotchAnchorId) => void;
  /** Places a notch freely anywhere inside the viewport (unmerging if pulled out of a group) and persists. */
  moveNotchToPosition: (name: NotchName, position: NotchPosition) => void;
  /** Merges `dragged` into `target`'s unified notch group and persists the layout. */
  mergeNotches: (dragged: NotchName, target: NotchName) => void;
  /** Splits `name` out of its merged group (preserving the remaining group's anchor position). */
  unmergeNotch: (name: NotchName) => void;
  /** Dissolves an entire merged group back into independent notches. */
  ungroupNotches: (leader: NotchName) => void;
  /** Leader notch ID of the currently expanded multi-notch container view, or null. */
  expandedMultiNotchLeader: NotchName | null;
  /** Opens the expanded multi-notch container view for a merged group leader. */
  openMultiNotchContainer: (leader: NotchName) => void;
  /** Closes the expanded multi-notch container view back into its compact merged bar. */
  closeMultiNotchContainer: () => void;
  /** Resets all notches back to their default perimeter positions and clears all merges. */
  resetNotchPositions: () => void;
  /** Updates the live drag-to-reposition preview state. */
  setDragState: (state: NotchRepositionDragState | null) => void;
  /** Currently expanded notch ID (or null when all notches are collapsed). */
  activeNotch: NotchName | null;
  /** Latched origin for the shared top-frame panel portal (stays stable during exit fades). */
  panelOrigin: NotchPanelOrigin;
  /** Sets the active panel origin explicitly (e.g. switching between games, picker, messages). */
  setPanelOrigin: (origin: NotchPanelOrigin) => void;
  /** Opens a notch (or invokes its registered onOpen handler) and collapses any other open notch. */
  openNotch: (name: NotchName, origin?: NotchPanelOrigin) => void;
  /** Closes a specific notch (if open) or whichever notch is active. */
  closeNotch: (name?: NotchName) => void;
  /** Toggles a notch using its registered handlers. */
  toggleNotch: (name: NotchName) => void;
  /** Collapses every open notch and plays the cancel cue. */
  collapseAll: () => void;
  /** Synchronizes a slot's local open boolean into context (for components with local open state). */
  syncNotchOpen: (
    name: NotchName,
    isOpen: boolean,
    origin?: NotchPanelOrigin,
  ) => void;
  /** Registers imperative open/close/toggle callbacks for a notch slot. Returns an unregister fn. */
  registerSlot: (name: NotchName, handlers: NotchSlotHandlers) => () => void;
  /** Broadcasts an in-notch tab switch for motion settling and listeners. */
  notifyTabChange: (
    notch: NotchName,
    direction: 1 | -1,
    tab?: string,
  ) => void;
  /** Centralized motion state and Framer Motion prop builder for all notches. */
  motion: NotchMotionState;
}

const DEFAULT_MOTION_STATE: NotchMotionState = {
  shouldReduceMotion: false,
  movieSelectPulse: 0,
  tabSwitchPulse: { notch: "", seq: 0, direction: 1 },
  triggerMovieSelectPulse: () => {},
  triggerTabSwitchPulse: () => {},
  getNotchMotionProps: (name: NotchName) => {
    const { edge, staggerIndex } = NOTCH_CONFIG[name];
    const dirY = edge === "top" ? -6 : 6;
    return {
      initial: { opacity: 0, y: dirY, scaleY: 0.94, scaleX: 0.98 },
      animate: { opacity: 1, x: 0, y: 0, scaleY: 1, scaleX: 1 },
      transition: {
        type: "spring" as const,
        stiffness: 380,
        damping: 30,
        mass: 0.65,
        delay: staggerIndex * 0.025,
      },
    };
  },
};

export const DEFAULT_NOTCH_CONTEXT: NotchContextValue = {
  registry: NOTCH_REGISTRY,
  positions: DEFAULT_NOTCH_POSITIONS,
  groups: [],
  hasCustomPositions: false,
  dragState: null,
  getNotchPosition: (name) => DEFAULT_NOTCH_POSITIONS[name],
  getNotchGroupMeta: (name) =>
    resolveNotchGroupMeta([], DEFAULT_NOTCH_POSITIONS, name),
  moveNotch: () => {},
  moveNotchToPosition: () => {},
  mergeNotches: () => {},
  unmergeNotch: () => {},
  ungroupNotches: () => {},
  expandedMultiNotchLeader: null,
  openMultiNotchContainer: () => {},
  closeMultiNotchContainer: () => {},
  resetNotchPositions: () => {},
  setDragState: () => {},
  activeNotch: null,
  panelOrigin: "filters",
  setPanelOrigin: () => {},
  openNotch: (name) => announceNotchExpand(name),
  closeNotch: () => {},
  toggleNotch: () => {},
  collapseAll: () => collapseAllNotches(),
  syncNotchOpen: () => {},
  registerSlot: () => () => {},
  notifyTabChange: (notch, direction, tab) =>
    announceNotchTabChange({ notch, direction, tab }),
  motion: DEFAULT_MOTION_STATE,
};

export const NotchContext = createContext<NotchContextValue>(DEFAULT_NOTCH_CONTEXT);

/** Reads the unified dynamic notch context. Safe outside a provider (returns defaults). */
export function useNotchContext(): NotchContextValue {
  return useContext(NotchContext);
}

/**
 * Registers a notch slot's open/close/toggle callbacks with `NotchContext` and
 * keeps its expanded state synchronized with context-level mutual exclusion.
 */
export function useNotchSlot(
  name: NotchName,
  options: {
    isOpen: boolean;
    onOpen?: () => void;
    onClose: () => void;
    onToggle?: () => void;
    panelOrigin?: NotchPanelOrigin;
  },
): { isActive: boolean } {
  const { activeNotch, registerSlot, syncNotchOpen } = useNotchContext();
  const handlersRef = useRef<NotchSlotHandlers>({
    onOpen: options.onOpen,
    onClose: options.onClose,
    onToggle: options.onToggle,
  });
  handlersRef.current = {
    onOpen: options.onOpen,
    onClose: options.onClose,
    onToggle: options.onToggle,
  };

  useEffect(() => {
    return registerSlot(name, {
      onOpen: () => handlersRef.current.onOpen?.(),
      onClose: () => handlersRef.current.onClose?.(),
      onToggle: () => handlersRef.current.onToggle?.(),
    });
  }, [name, registerSlot]);

  useEffect(() => {
    syncNotchOpen(name, options.isOpen, options.panelOrigin);
  }, [name, options.isOpen, options.panelOrigin, syncNotchOpen]);

  // A slot can unmount while still open (e.g. a dismissed PIN dialog); release the notch so its scrim clears.
  const openRef = useRef(options.isOpen);
  openRef.current = options.isOpen;
  useEffect(() => {
    return () => {
      if (openRef.current) {
        syncNotchOpen(name, false);
      }
    };
  }, [name, syncNotchOpen]);

  return { isActive: activeNotch === name };
}
