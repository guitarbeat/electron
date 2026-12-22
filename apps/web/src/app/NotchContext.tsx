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
  getNotchGroupMeta as resolveNotchGroupMeta,
  loadStoredNotchGroups,
  loadStoredNotchPositions,
  mergeNotchesInGroups,
  resolveNotchIslandCollisions,
  saveStoredNotchGroups,
  saveStoredNotchPositions,
  toNotchAnchorId,
  unmergeNotchFromGroups,
  type NotchAnchorId,
  type NotchGroupsList,
  type NotchName,
  type NotchPanelOrigin,
  type NotchPosition,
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
import {
  playNotchMergeSuccess,
  playNotchUnmergeRelease,
} from "@/services/notchTactileAudio";
import { playXmbCue, playXmbOpen, playXmbSelect } from "@/services/xmbAudio";

/**
 * Unified dynamic notch state & motion provider.
 * Replaces cross-notch prop drilling and coordinates exclusive expansion, panel origin
 * latching, draggable anchor positions, Framer Motion spring/pulse choreography, and root
 * `data-active-notch` / `data-notch-scrim` attributes across all registered notches.
 */
export function NotchProvider({ children }: { children: ReactNode }) {
  const shouldReduceMotion = useReducedMotion();
  const [groups, setGroups] = useState<NotchGroupsList>(() =>
    loadStoredNotchGroups(),
  );
  const [positions, setPositions] = useState<NotchPositionsMap>(() => {
    const loadedPositions = loadStoredNotchPositions();
    const loadedGroups = loadStoredNotchGroups();
    const resolved = resolveNotchIslandCollisions(loadedPositions, loadedGroups);
    if (resolved !== loadedPositions) {
      saveStoredNotchPositions(resolved);
    }
    return resolved;
  });
  const [dragState, setDragState] = useState<NotchRepositionDragState | null>(
    null,
  );
  const [activeNotch, setActiveNotch] = useState<NotchName | null>(null);
  const [expandedMultiNotchLeader, setExpandedMultiNotchLeader] =
    useState<NotchName | null>(null);
  const [panelOrigin, setPanelOrigin] = useState<NotchPanelOrigin>("filters");
  const [movieSelectPulse, setMovieSelectPulse] = useState(0);
  const [tabSwitchPulse, setTabSwitchPulse] = useState<TabSwitchPulse>({
    notch: "",
    seq: 0,
    direction: 1,
  });

  const groupsRef = useRef<NotchGroupsList>(groups);
  groupsRef.current = groups;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleResize = () => {
      setPositions((prev) => {
        const resolved = resolveNotchIslandCollisions(prev, groupsRef.current);
        if (resolved === prev) return prev;
        saveStoredNotchPositions(resolved);
        return resolved;
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const hasCustomPositions = useMemo(
    () => areNotchPositionsCustom(positions) || groups.length > 0,
    [groups.length, positions],
  );

  const getNotchGroupMeta = useCallback(
    (name: NotchName) => resolveNotchGroupMeta(groups, positions, name),
    [groups, positions],
  );

  const getNotchPosition = useCallback(
    (name: NotchName) => resolveNotchGroupMeta(groups, positions, name).position,
    [groups, positions],
  );

  const moveNotch = useCallback(
    (name: NotchName, targetAnchor: NotchAnchorId) => {
      const { groups: nextGroups, promoted } = unmergeNotchFromGroups(
        groupsRef.current,
        name,
      );
      if (nextGroups !== groupsRef.current) {
        setGroups(nextGroups);
        saveStoredNotchGroups(nextGroups);
      }

      setPositions((prev) => {
        const currentPos = prev[name];
        const currentAnchor = toNotchAnchorId(currentPos);
        if (!currentPos.free && currentAnchor === targetAnchor && !promoted) {
          return prev;
        }

        const targetPos = NOTCH_ANCHORS[targetAnchor];
        const occupant = DYNAMIC_NOTCH_NAMES.find(
          (id) =>
            id !== name &&
            !prev[id].free &&
            toNotchAnchorId(prev[id]) === targetAnchor,
        );

        const draft: NotchPositionsMap = {
          ...prev,
          ...(promoted ? { [promoted.newLeader]: prev[promoted.oldLeader] } : {}),
          [name]: targetPos,
          ...(occupant && !currentPos.free && !promoted
            ? { [occupant]: currentPos }
            : {}),
        };
        const next = resolveNotchIslandCollisions(draft, nextGroups, name);
        saveStoredNotchPositions(next);
        return next;
      });
      playXmbSelect();
    },
    [],
  );

  const moveNotchToPosition = useCallback(
    (name: NotchName, position: NotchPosition) => {
      const { groups: nextGroups, promoted } = unmergeNotchFromGroups(
        groupsRef.current,
        name,
      );
      if (nextGroups !== groupsRef.current) {
        setGroups(nextGroups);
        saveStoredNotchGroups(nextGroups);
        playNotchUnmergeRelease();
      }

      setPositions((prev) => {
        const draft: NotchPositionsMap = {
          ...prev,
          ...(promoted ? { [promoted.newLeader]: prev[promoted.oldLeader] } : {}),
          [name]: position,
        };
        const next = resolveNotchIslandCollisions(draft, nextGroups, name);
        saveStoredNotchPositions(next);
        return next;
      });
      setExpandedMultiNotchLeader((prev) => {
        if (!prev) return null;
        if (promoted && prev === promoted.oldLeader) {
          const remaining = nextGroups.find((group) => group[0] === promoted.newLeader);
          return remaining && remaining.length >= 2 ? promoted.newLeader : null;
        }
        const stillMerged = nextGroups.some((group) => group[0] === prev && group.length >= 2);
        return stillMerged ? prev : null;
      });
      playXmbSelect();
    },
    [],
  );

  const mergeNotches = useCallback((dragged: NotchName, target: NotchName) => {
    const { groups: nextGroups, promoted } = mergeNotchesInGroups(
      groupsRef.current,
      dragged,
      target,
    );
    if (nextGroups === groupsRef.current) return;
    setGroups(nextGroups);
    saveStoredNotchGroups(nextGroups);
    const mergedGroup = nextGroups.find(
      (group) => group.includes(target) && group.includes(dragged),
    );
    const priorityLeader = mergedGroup?.[0];
    setPositions((prev) => {
      const draft: NotchPositionsMap = promoted
        ? {
            ...prev,
            [promoted.newLeader]: prev[promoted.oldLeader],
          }
        : prev;
      const next = resolveNotchIslandCollisions(
        draft,
        nextGroups,
        priorityLeader,
      );
      if (next === prev) return prev;
      saveStoredNotchPositions(next);
      return next;
    });
    if (mergedGroup && mergedGroup.length >= 2) {
      setExpandedMultiNotchLeader(mergedGroup[0]);
    }
    playNotchMergeSuccess();
    playXmbOpen();
  }, []);

  const unmergeNotch = useCallback((name: NotchName) => {
    const { groups: nextGroups, promoted } = unmergeNotchFromGroups(
      groupsRef.current,
      name,
    );
    if (nextGroups === groupsRef.current) return;
    setGroups(nextGroups);
    saveStoredNotchGroups(nextGroups);
    setPositions((prev) => {
      const draft: NotchPositionsMap = promoted
        ? {
            ...prev,
            [promoted.newLeader]: prev[promoted.oldLeader],
          }
        : prev;
      const next = resolveNotchIslandCollisions(
        draft,
        nextGroups,
        promoted?.newLeader,
      );
      if (next === prev) return prev;
      saveStoredNotchPositions(next);
      return next;
    });
    setExpandedMultiNotchLeader((prev) => {
      if (!prev) return null;
      if (promoted && prev === promoted.oldLeader) {
        const remaining = nextGroups.find((group) => group[0] === promoted.newLeader);
        return remaining && remaining.length >= 2 ? promoted.newLeader : null;
      }
      const stillMerged = nextGroups.some((group) => group[0] === prev && group.length >= 2);
      return stillMerged ? prev : null;
    });
    playNotchUnmergeRelease();
    playXmbCue("cancel");
  }, []);

  const ungroupNotches = useCallback((leader: NotchName) => {
    const targetGroup = groupsRef.current.find((group) => group[0] === leader);
    if (!targetGroup) return;
    const nextGroups = groupsRef.current.filter((group) => group[0] !== leader);
    setGroups(nextGroups);
    saveStoredNotchGroups(nextGroups);
    setPositions((prev) => {
      const next = resolveNotchIslandCollisions(prev, nextGroups, leader);
      if (next === prev) return prev;
      saveStoredNotchPositions(next);
      return next;
    });
    setExpandedMultiNotchLeader((prev) => (prev === leader ? null : prev));
    playNotchUnmergeRelease();
    playXmbCue("cancel");
  }, []);

  const openMultiNotchContainer = useCallback((leader: NotchName) => {
    const targetGroup = groupsRef.current.find(
      (group) => group[0] === leader && group.length >= 2,
    );
    if (!targetGroup) return;
    setExpandedMultiNotchLeader(leader);
    playXmbOpen();
  }, []);

  const closeMultiNotchContainer = useCallback(() => {
    setExpandedMultiNotchLeader((prev) => {
      if (prev) playXmbCue("cancel");
      return null;
    });
  }, []);

  const resetNotchPositions = useCallback(() => {
    const defaults: NotchPositionsMap = { ...DEFAULT_NOTCH_POSITIONS };
    setPositions(defaults);
    setGroups([]);
    setExpandedMultiNotchLeader(null);
    saveStoredNotchPositions(defaults);
    saveStoredNotchGroups([]);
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
        }
        // Always set it: a slot unmounting in this same commit may have just queued a clear.
        setActiveNotch(name);
        const group = groupsRef.current.find((entry) => entry.includes(name));
        setExpandedMultiNotchLeader((prev) => {
          if (group && group.length >= 2) return group[0];
          return prev ? null : prev;
        });
        const resolvedOrigin = origin ?? NOTCH_CONFIG[name].defaultPanelOrigin;
        if (resolvedOrigin) {
          setPanelOrigin(resolvedOrigin);
        }
      } else if (activeNotchRef.current === name) {
        setActiveNotch(null);
        setExpandedMultiNotchLeader(null);
      }
    },
    [collapseOthers],
  );

  const openNotch = useCallback(
    (name: NotchName, origin?: NotchPanelOrigin) => {
      collapseOthers(name);
      const group = groupsRef.current.find((entry) => entry.includes(name));
      setExpandedMultiNotchLeader(group && group.length >= 2 ? group[0] : null);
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
    setExpandedMultiNotchLeader(null);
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

  // Mirror active notch, expanded multi-notch container, and scrim state onto :root
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (activeNotch) {
      root.setAttribute("data-active-notch", activeNotch);
    } else {
      root.removeAttribute("data-active-notch");
    }
    if (expandedMultiNotchLeader) {
      root.setAttribute("data-multi-notch-expanded", expandedMultiNotchLeader);
    } else {
      root.removeAttribute("data-multi-notch-expanded");
    }
    if (activeNotch || expandedMultiNotchLeader) {
      root.setAttribute("data-notch-scrim", "true");
    } else {
      root.removeAttribute("data-notch-scrim");
    }
    return () => {
      root.removeAttribute("data-active-notch");
      root.removeAttribute("data-multi-notch-expanded");
      root.removeAttribute("data-notch-scrim");
    };
  }, [activeNotch, expandedMultiNotchLeader]);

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
      setExpandedMultiNotchLeader(null);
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
      groups,
      hasCustomPositions,
      dragState,
      getNotchPosition,
      getNotchGroupMeta,
      moveNotch,
      moveNotchToPosition,
      mergeNotches,
      unmergeNotch,
      ungroupNotches,
      expandedMultiNotchLeader,
      openMultiNotchContainer,
      closeMultiNotchContainer,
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
      closeMultiNotchContainer,
      closeNotch,
      collapseAll,
      dragState,
      expandedMultiNotchLeader,
      getNotchGroupMeta,
      getNotchPosition,
      groups,
      hasCustomPositions,
      mergeNotches,
      motion,
      moveNotch,
      moveNotchToPosition,
      notifyTabChange,
      openMultiNotchContainer,
      openNotch,
      panelOrigin,
      positions,
      registerSlot,
      resetNotchPositions,
      syncNotchOpen,
      toggleNotch,
      ungroupNotches,
      unmergeNotch,
    ],
  );

  return <NotchContext.Provider value={value}>{children}</NotchContext.Provider>;
}
