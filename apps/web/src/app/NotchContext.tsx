import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useReducedMotion } from "motion/react";
import {
  DEFAULT_NOTCH_POSITIONS,
  DYNAMIC_NOTCH_NAMES,
  NOTCH_ANCHORS,
  NOTCH_CONFIG,
  NOTCH_EVENTS,
  NOTCH_REGISTRY,
  announceNotchExpand,
  announceNotchTabChange,
  areNotchPositionsCustom,
  collapseAllNotches,
  loadStoredNotchPositions,
  saveStoredNotchPositions,
  toNotchAnchorId,
  type NotchAnchorId,
  type NotchName,
  type NotchPanelOrigin,
  type NotchPositionsMap,
  type NotchTabChangeDetail,
} from "./dynamicNotch";
import {
  NotchContext,
  type NotchContextValue,
  type NotchMotionState,
  type NotchRepositionDragState,
  type NotchSlotHandlers,
  type TabSwitchPulse,
} from "./notchContextValue";
import { playXmbCue, playXmbOpen, playXmbSelect } from "@/services/xmbAudio";

/**
 * Unified dynamic notch state & motion provider.
 * Replaces cross-notch prop drilling and coordinates exclusive expansion, panel origin
 * latching, draggable anchor positions, Framer Motion spring/pulse choreography, and root
 * `data-active-notch` / `data-notch-scrim` attributes across all registered notches.
 */
export function NotchProvider({ children }: { children: ReactNode }) {
  const shouldReduceMotion = useReducedMotion();
  const [positions, setPositions] = useState<NotchPositionsMap>(() =>
    loadStoredNotchPositions(),
  );
  const [dragState, setDragState] = useState<NotchRepositionDragState | null>(
    null,
  );
  const [activeNotch, setActiveNotch] = useState<NotchName | null>(null);
  const [panelOrigin, setPanelOrigin] = useState<NotchPanelOrigin>("filters");
  const [movieSelectPulse, setMovieSelectPulse] = useState(0);
  const [tabSwitchPulse, setTabSwitchPulse] = useState<TabSwitchPulse>({
    notch: "",
    seq: 0,
    direction: 1,
  });

  const hasCustomPositions = useMemo(
    () => areNotchPositionsCustom(positions),
    [positions],
  );

  const getNotchPosition = useCallback(
    (name: NotchName) => positions[name] ?? DEFAULT_NOTCH_POSITIONS[name],
    [positions],
  );

  const moveNotch = useCallback(
    (name: NotchName, targetAnchor: NotchAnchorId) => {
      setPositions((prev) => {
        const currentPos = prev[name];
        const currentAnchor = toNotchAnchorId(currentPos);
        if (currentAnchor === targetAnchor) return prev;

        const targetPos = NOTCH_ANCHORS[targetAnchor];
        const occupant = DYNAMIC_NOTCH_NAMES.find(
          (id) => id !== name && toNotchAnchorId(prev[id]) === targetAnchor,
        );

        const next: NotchPositionsMap = {
          ...prev,
          [name]: targetPos,
          ...(occupant ? { [occupant]: currentPos } : {}),
        };
        saveStoredNotchPositions(next);
        return next;
      });
      playXmbSelect();
    },
    [],
  );

  const resetNotchPositions = useCallback(() => {
    const defaults: NotchPositionsMap = { ...DEFAULT_NOTCH_POSITIONS };
    setPositions(defaults);
    saveStoredNotchPositions(defaults);
    playXmbCue("cancel");
  }, []);

  const activeNotchRef = useRef<NotchName | null>(null);
  activeNotchRef.current = activeNotch;

  const slotsRef = useRef<Map<NotchName, Set<NotchSlotHandlers>>>(new Map());

  const invokeSlot = useCallback(
    (name: NotchName, action: keyof NotchSlotHandlers) => {
      const handlers = slotsRef.current.get(name);
      if (!handlers) return;
      for (const entry of handlers) {
        entry[action]?.();
      }
    },
    [],
  );

  const registerSlot = useCallback(
    (name: NotchName, handlers: NotchSlotHandlers) => {
      let set = slotsRef.current.get(name);
      if (!set) {
        set = new Set();
        slotsRef.current.set(name, set);
      }
      set.add(handlers);
      return () => {
        set?.delete(handlers);
        if (set?.size === 0) {
          slotsRef.current.delete(name);
        }
      };
    },
    [],
  );

  const collapseOthers = useCallback(
    (except: NotchName | null) => {
      for (const name of slotsRef.current.keys()) {
        if (name !== except) {
          invokeSlot(name, "onClose");
        }
      }
    },
    [invokeSlot],
  );

  const syncNotchOpen = useCallback(
    (name: NotchName, isOpen: boolean, origin?: NotchPanelOrigin) => {
      if (isOpen) {
        if (activeNotchRef.current !== name) {
          collapseOthers(name);
          setActiveNotch(name);
        }
        const resolvedOrigin = origin ?? NOTCH_CONFIG[name].defaultPanelOrigin;
        if (resolvedOrigin) {
          setPanelOrigin(resolvedOrigin);
        }
      } else if (activeNotchRef.current === name) {
        setActiveNotch(null);
      }
    },
    [collapseOthers],
  );

  const openNotch = useCallback(
    (name: NotchName, origin?: NotchPanelOrigin) => {
      collapseOthers(name);
      const resolvedOrigin = origin ?? NOTCH_CONFIG[name].defaultPanelOrigin;
      if (resolvedOrigin) {
        setPanelOrigin(resolvedOrigin);
      }
      setActiveNotch(name);
      playXmbOpen();
      announceNotchExpand(name);
      invokeSlot(name, "onOpen");
    },
    [collapseOthers, invokeSlot],
  );

  const closeNotch = useCallback(
    (name?: NotchName) => {
      const target = name ?? activeNotchRef.current;
      if (!target) return;
      invokeSlot(target, "onClose");
      if (activeNotchRef.current === target) {
        setActiveNotch(null);
      }
    },
    [invokeSlot],
  );

  const toggleNotch = useCallback(
    (name: NotchName) => {
      const handlers = slotsRef.current.get(name);
      let handledByToggle = false;
      if (handlers) {
        for (const entry of handlers) {
          if (entry.onToggle) {
            entry.onToggle();
            handledByToggle = true;
          }
        }
      }
      if (handledByToggle) return;
      if (activeNotchRef.current === name) {
        playXmbCue("cancel");
        closeNotch(name);
      } else {
        openNotch(name);
      }
    },
    [closeNotch, openNotch],
  );

  const collapseAll = useCallback(() => {
    collapseOthers(null);
    setActiveNotch(null);
    collapseAllNotches();
  }, [collapseOthers]);

  const triggerMovieSelectPulse = useCallback(() => {
    setMovieSelectPulse((prev) => prev + 1);
  }, []);

  const triggerTabSwitchPulse = useCallback(
    (notch: NotchName, direction: 1 | -1) => {
      setTabSwitchPulse((prev) => ({
        notch,
        seq: prev.seq + 1,
        direction,
      }));
    },
    [],
  );

  const notifyTabChange = useCallback(
    (notch: NotchName, direction: 1 | -1, tab?: string) => {
      if (typeof window !== "undefined") {
        announceNotchTabChange({ notch, direction, tab });
      } else {
        triggerTabSwitchPulse(notch, direction);
      }
    },
    [triggerTabSwitchPulse],
  );

  // Mirror active notch & scrim state onto :root for clean attribute-driven CSS rules
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (activeNotch) {
      root.setAttribute("data-active-notch", activeNotch);
      root.setAttribute("data-notch-scrim", "true");
    } else {
      root.removeAttribute("data-active-notch");
      root.removeAttribute("data-notch-scrim");
    }
    return () => {
      root.removeAttribute("data-active-notch");
      root.removeAttribute("data-notch-scrim");
    };
  }, [activeNotch]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (dragState) {
      root.setAttribute("data-notch-repositioning", dragState.notch);
    } else {
      root.removeAttribute("data-notch-repositioning");
    }
    return () => {
      root.removeAttribute("data-notch-repositioning");
    };
  }, [dragState]);

  // Thin bridge keeping legacy/external window notch events synchronized with context
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleExpand = (event: Event) => {
      const name = (event as CustomEvent<NotchName>).detail;
      if (!name || !(name in NOTCH_CONFIG)) return;
      setActiveNotch(name);
      const defaultOrigin = NOTCH_CONFIG[name].defaultPanelOrigin;
      if (defaultOrigin) setPanelOrigin(defaultOrigin);
    };

    const handleCollapseAll = () => {
      setActiveNotch(null);
    };

    const handleMovieSelected = () => {
      setMovieSelectPulse((prev) => prev + 1);
    };

    const handleTabChange = (event: Event) => {
      const detail = (event as CustomEvent<Partial<NotchTabChangeDetail>>).detail;
      setTabSwitchPulse((prev) => ({
        notch: detail?.notch ?? "settings",
        seq: prev.seq + 1,
        direction: detail?.direction ?? 1,
      }));
    };

    window.addEventListener(NOTCH_EVENTS.expand, handleExpand);
    window.addEventListener(NOTCH_EVENTS.collapseAll, handleCollapseAll);
    window.addEventListener(NOTCH_EVENTS.movieSelected, handleMovieSelected);
    window.addEventListener(NOTCH_EVENTS.tabChange, handleTabChange);

    return () => {
      window.removeEventListener(NOTCH_EVENTS.expand, handleExpand);
      window.removeEventListener(NOTCH_EVENTS.collapseAll, handleCollapseAll);
      window.removeEventListener(NOTCH_EVENTS.movieSelected, handleMovieSelected);
      window.removeEventListener(NOTCH_EVENTS.tabChange, handleTabChange);
    };
  }, []);

  const getNotchMotionProps = useCallback(
    (name: NotchName) => {
      const { staggerIndex, pulseOnMovieSelect } = NOTCH_CONFIG[name];
      const { edge } = positions[name] ?? DEFAULT_NOTCH_POSITIONS[name];

      if (shouldReduceMotion) {
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          transition: { duration: 0.14 },
        };
      }

      const dirY = edge === "top" ? -6 : 6;
      if (
        !pulseOnMovieSelect ||
        (tabSwitchPulse.seq > 0 && tabSwitchPulse.notch === name)
      ) {
        return {
          initial: false as const,
          animate: { opacity: 1, x: 0, y: 0, scaleY: 1, scaleX: 1 },
          transition: { duration: 0.2 },
        };
      }

      if (movieSelectPulse > 0) {
        return {
          initial: {
            opacity: 1,
            y: dirY * 0.45,
            scaleY: 0.96,
            scaleX: 0.985,
          },
          animate: { opacity: 1, x: 0, y: 0, scaleY: 1, scaleX: 1 },
          transition: {
            duration: 0.32,
            ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
            delay: staggerIndex * 0.02,
          },
        };
      }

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
    [movieSelectPulse, positions, shouldReduceMotion, tabSwitchPulse],
  );

  const motion = useMemo<NotchMotionState>(
    () => ({
      shouldReduceMotion,
      movieSelectPulse,
      tabSwitchPulse,
      triggerMovieSelectPulse,
      triggerTabSwitchPulse,
      getNotchMotionProps,
    }),
    [
      getNotchMotionProps,
      movieSelectPulse,
      shouldReduceMotion,
      tabSwitchPulse,
      triggerMovieSelectPulse,
      triggerTabSwitchPulse,
    ],
  );

  const value = useMemo<NotchContextValue>(
    () => ({
      registry: NOTCH_REGISTRY,
      positions,
      hasCustomPositions,
      dragState,
      getNotchPosition,
      moveNotch,
      resetNotchPositions,
      setDragState,
      activeNotch,
      panelOrigin,
      setPanelOrigin,
      openNotch,
      closeNotch,
      toggleNotch,
      collapseAll,
      syncNotchOpen,
      registerSlot,
      notifyTabChange,
      motion,
    }),
    [
      activeNotch,
      closeNotch,
      collapseAll,
      dragState,
      getNotchPosition,
      hasCustomPositions,
      motion,
      moveNotch,
      notifyTabChange,
      openNotch,
      panelOrigin,
      positions,
      registerSlot,
      resetNotchPositions,
      syncNotchOpen,
      toggleNotch,
    ],
  );

  return <NotchContext.Provider value={value}>{children}</NotchContext.Provider>;
}
