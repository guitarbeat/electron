/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  getNotchMemberStyleVars,
  getNotchSurfaceEdge,
  leaveNotchGhost,
  observeElementHeight,
} from "./dynamicNotch";
import { NotchProvider } from "./NotchContext";
import { useNotchContext } from "./notchContextValue";
import { NotchDropZones } from "@/components/notches/DynamicNotchPrimitives";
import { MultiNotchContainerView } from "@/components/notches/MultiNotchContainerView";
import { useSwipeToDismiss } from "@/hooks/ui/useSwipeToDismiss";

interface TopFrameContextValue {
  target: HTMLDivElement | null;
  setTarget: (target: HTMLDivElement | null) => void;
  accountTarget: HTMLDivElement | null;
  setAccountTarget: (target: HTMLDivElement | null) => void;
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
}

const TopFrameContext = createContext<TopFrameContextValue>({
  target: null,
  setTarget: () => {},
  accountTarget: null,
  setAccountTarget: () => {},
  modalOpen: false,
  setModalOpen: () => {},
});

export const useTopFrame = () => useContext(TopFrameContext);

export function TopFrameProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [accountTarget, setAccountTarget] = useState<HTMLDivElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const value = useMemo(
    () => ({
      target,
      setTarget,
      accountTarget,
      setAccountTarget,
      modalOpen,
      setModalOpen,
    }),
    [target, accountTarget, modalOpen],
  );

  return (
    <TopFrameContext.Provider value={value}>
      <NotchProvider>{children}</NotchProvider>
    </TopFrameContext.Provider>
  );
}

/**
 * The inside of the expanded notch that owns the open panel (Add suggestions, Settings, or
 * Activities). It has no surface of its own: the notch body drawn behind it grows to the
 * published `--dyn-panel-h`, and this clip grows with it on the same curve.
 */
export function TopFrameViewport() {
  const { target, setTarget, modalOpen } = useTopFrame();
  const { collapseAll } = useNotchContext();
  const [height, setHeight] = useState(0);
  const panelViewportRef = useRef<HTMLDivElement | null>(null);

  // Flag when the Filters & Settings content continues below the fold so CSS can
  // draw a subtle bottom fade instead of letting items look silently cut off.
  useLayoutEffect(() => {
    const viewport = panelViewportRef.current;
    if (!viewport || !target) return;
    const update = () => {
      const more = target.scrollHeight - target.clientHeight - target.scrollTop > 4;
      viewport.setAttribute("data-scroll-more", more ? "true" : "false");
    };
    update();
    target.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(target);
    const mutations = new MutationObserver(update);
    mutations.observe(target, { childList: true, subtree: true, attributes: true });
    window.addEventListener("resize", update);
    return () => {
      target.removeEventListener("scroll", update);
      resize?.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", update);
      viewport.removeAttribute("data-scroll-more");
    };
  }, [target, height]);

  useSwipeToDismiss({
    ref: panelViewportRef,
    isOpen: height > 0 && !modalOpen,
    onDismiss: collapseAll,
  });

  useLayoutEffect(() => {
    if (!target) return;
    const root = document.documentElement;
    return observeElementHeight(
      target,
      (next) => {
        setHeight(next);
        root.style.setProperty("--dyn-panel-h", `${next}px`);
      },
      {
        measure: (el) => (modalOpen ? 0 : Math.ceil(el.getBoundingClientRect().height)),
      },
    );
  }, [target, modalOpen]);

  return (
    <>
      <div
        ref={panelViewportRef}
        className="top-frame-panels"
        data-modal-open={modalOpen}
        data-expanded={height > 0}
      >
        <div ref={setTarget} className="top-frame-panels__content" />
      </div>
      <MultiNotchContainerView />
      <NotchDropZones />
    </>
  );
}

export function TopFramePanel({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const { target } = useTopFrame();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    // Refs attach before layout effects, so this is the panel node portaled into `target`.
    const node = panelRef.current;
    const host = target?.parentElement ?? null;
    return () => leaveNotchGhost(node, host);
  }, [target]);

  const panelNode = (
    <div
      key={`frame-panel-${name}`}
      ref={panelRef}
      className="top-frame-panel"
      data-frame-panel={name}
    >
      {children}
    </div>
  );

  return target ? createPortal(panelNode, target) : <>{children}</>;
}

export function AccountPinViewport() {
  const { accountTarget, setAccountTarget } = useTopFrame();
  const { getNotchGroupMeta } = useNotchContext();
  const profilesGroupMeta = getNotchGroupMeta("profiles");
  const profilesPos = profilesGroupMeta.position;
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    if (!accountTarget) return;
    const root = document.documentElement;
    const disconnect = observeElementHeight(
      accountTarget,
      (next) => {
        setHeight(next);
        root.style.setProperty("--dyn-pin-h", `${next}px`);
      },
      {
        observeMutations: true,
        measure: (el) => {
          const child = el.firstElementChild as HTMLElement | null;
          return child ? Math.ceil(child.getBoundingClientRect().height) : 0;
        },
      },
    );
    return () => {
      disconnect();
      root.style.setProperty("--dyn-pin-h", "0px");
    };
  }, [accountTarget]);

  const profilesSurface = getNotchSurfaceEdge(profilesPos);
  const profilesStyle = getNotchMemberStyleVars(profilesGroupMeta, "profiles");

  return (
    <div
      ref={setAccountTarget}
      className="account-pin-viewport"
      data-expanded={height > 0}
      data-notch-edge={profilesPos.edge}
      data-notch-align={profilesPos.align}
      data-notch-surface={profilesSurface}
      data-notch-free={profilesPos.free ? "true" : undefined}
      data-notch-merged={profilesGroupMeta.isMerged ? "true" : undefined}
      style={profilesStyle as React.CSSProperties | undefined}
    />
  );
}
