/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { leaveNotchGhost } from "./dynamicNotch";

const TopFrameContext = createContext<{
  target: HTMLDivElement | null;
  setTarget: (target: HTMLDivElement | null) => void;
  accountTarget: HTMLDivElement | null;
  setAccountTarget: (target: HTMLDivElement | null) => void;
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
}>({ target: null, setTarget: () => {}, accountTarget: null, setAccountTarget: () => {}, modalOpen: false, setModalOpen: () => {} });

export const useTopFrame = () => useContext(TopFrameContext);

export function TopFrameProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [accountTarget, setAccountTarget] = useState<HTMLDivElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const value = useMemo(() => ({ target, setTarget, accountTarget, setAccountTarget, modalOpen, setModalOpen }), [target, accountTarget, modalOpen]);
  return <TopFrameContext.Provider value={value}>{children}</TopFrameContext.Provider>;
}

/**
 * The inside of the expanded notch that owns the open panel (Add suggestions, Settings, or the
 * movie picker). It has no surface of its own: the notch body drawn behind it grows to the
 * published `--dyn-panel-h`, and this clip grows with it on the same curve.
 */
export function TopFrameViewport() {
  const { target, setTarget, modalOpen } = useTopFrame();
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    if (!target) return;
    const root = document.documentElement;
    const measure = () => {
      const next = modalOpen ? 0 : Math.ceil(target.getBoundingClientRect().height);
      setHeight(next);
      root.style.setProperty("--dyn-panel-h", `${next}px`);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [target, modalOpen]);

  return (
    <div className="top-frame-panels" data-modal-open={modalOpen} data-expanded={height > 0}>
      <div ref={setTarget} className="top-frame-panels__content" />
    </div>
  );
}

export function TopFramePanel({ name, children }: { name: string; children: ReactNode }) {
  const { target } = useTopFrame();
  const shouldReduceMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    // Refs attach before layout effects, so this is the panel node portaled into `target`.
    const node = panelRef.current;
    const host = target?.parentElement ?? null;
    return () => leaveNotchGhost(node, host);
  }, [target]);
  const isBottomOrigin = name === "filters";
  const isTvRuntime =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("is-tv-runtime");
  const enterOffset = isBottomOrigin ? (isTvRuntime ? 8 : 12) : (isTvRuntime ? -8 : -10);
  const panelNode = (
    <motion.div
      key={`frame-panel-${name}`}
      ref={panelRef}
      className="top-frame-panel"
      data-frame-panel={name}
      initial={
        shouldReduceMotion
          ? { opacity: 0 }
          : { opacity: 0, y: enterOffset, scale: isTvRuntime ? 0.985 : 0.975 }
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        shouldReduceMotion
          ? { duration: 0.14 }
          : isTvRuntime
            ? { type: "spring", stiffness: 450, damping: 35, mass: 0.65 }
            : { type: "spring", stiffness: 420, damping: 32, mass: 0.65 }
      }
    >
      {children}
    </motion.div>
  );
  return target ? createPortal(panelNode, target) : <>{children}</>;
}

export function AccountPinViewport() {
  const { accountTarget, setAccountTarget } = useTopFrame();
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    if (!accountTarget) return;
    const root = document.documentElement;
    const measure = () => {
      const child = accountTarget.firstElementChild as HTMLElement | null;
      const next = child ? Math.ceil(child.getBoundingClientRect().height) : 0;
      setHeight(next);
      root.style.setProperty("--dyn-pin-h", `${next}px`);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(accountTarget);
    const mutObserver = new MutationObserver(() => {
      measure();
      const child = accountTarget.firstElementChild;
      if (child) observer.observe(child);
    });
    mutObserver.observe(accountTarget, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutObserver.disconnect();
      root.style.setProperty("--dyn-pin-h", "0px");
    };
  }, [accountTarget]);

  return (
    <div
      ref={setAccountTarget}
      className="account-pin-viewport"
      data-expanded={height > 0}
    />
  );
}
