/** @vitest-environment jsdom */
import { useRef, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  DEFAULT_NOTCH_POSITIONS,
  DOCK_NOTCH_REGISTRY,
  DYNAMIC_NOTCH_NAMES,
  NOTCH_CONFIG,
  NOTCH_EVENTS,
  NOTCH_REGISTRY,
  announceNotchTabChange,
  buildFreeNotchPosition,
  collapseAllNotches,
  getNotchGroupMeta,
  getNotchPanelStyleVars,
  leaveNotchGhost,
  openSettingsNotch,
  resolveNotchIslandCollisions,
  saveStoredNotchGroups,
  saveStoredNotchPositions,
  toggleSettingsNotch,
  useExclusiveNotch,
  useNotchDismiss,
  useNotchGripDrag,
  useSettingsNotchCommands,
  type NotchGroupsList,
  type NotchName,
  type NotchPositionsMap,
} from "./dynamicNotch";
import { NotchProvider } from "./NotchContext";
import { useNotchContext, useNotchSlot } from "./notchContextValue";
import { AccountPinViewport, TopFramePanel, TopFrameProvider, TopFrameViewport, useTopFrame } from "./TopFramePanels";
import { NotchPanel } from "@/components/notches/NotchPanel";
import { NotchShell } from "@/components/notches/NotchShell";
import { FrameEffect } from "@/components/ui/Primitives";
import { resetNotchTactileAudioThrottle } from "@/services/notchTactileAudio";
import { XMB_SOUND_STORAGE_KEY } from "@/services/xmbAudio";
import { createPortal } from "react-dom";

afterEach(cleanup);

function Notch({ name }: { name: NotchName }) {
  const [open, setOpen] = useState(false);
  useExclusiveNotch(name, open, () => setOpen(false));
  return <button type="button" aria-expanded={open} onClick={() => setOpen(true)}>{name}</button>;
}

it("exposes declarative registry and canonical metadata for all 5 dynamic notches", () => {
  expect(DYNAMIC_NOTCH_NAMES).toEqual(["search", "activities", "add", "settings", "profiles"]);
  expect(NOTCH_REGISTRY.map((entry) => entry.id)).toEqual(DYNAMIC_NOTCH_NAMES);
  expect(DOCK_NOTCH_REGISTRY.map((entry) => entry.id)).toEqual([
    "search",
    "activities",
    "add",
    "settings",
  ]);
  expect(NOTCH_CONFIG.search).toMatchObject({ edge: "top", align: "left", hostLocation: "dock" });
  expect(NOTCH_CONFIG.activities).toMatchObject({ edge: "top", align: "center", hostLocation: "dock", defaultPanelOrigin: "games" });
  expect(NOTCH_CONFIG.add).toMatchObject({ edge: "top", align: "right", hostLocation: "dock", defaultPanelOrigin: "add" });
  expect(NOTCH_CONFIG.settings).toMatchObject({ edge: "bottom", align: "left", hostLocation: "dock", defaultPanelOrigin: "filters" });
  expect(NOTCH_CONFIG.profiles).toMatchObject({ edge: "bottom", align: "right", hostLocation: "corner" });
});

it("keeps only one notch expanded: opening one collapses the others, and collapseAllNotches closes the active notch", () => {
  render(<><Notch name="search" /><Notch name="activities" /><Notch name="settings" /><Notch name="profiles" /></>);
  const button = (name: string) => screen.getByRole("button", { name });
  fireEvent.click(button("settings"));
  expect(button("settings")).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(button("activities"));
  expect(button("activities")).toHaveAttribute("aria-expanded", "true");
  expect(button("settings")).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button("profiles"));
  expect(button("profiles")).toHaveAttribute("aria-expanded", "true");
  expect(button("activities")).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button("search"));
  expect(button("search")).toHaveAttribute("aria-expanded", "true");
  expect(button("profiles")).toHaveAttribute("aria-expanded", "false");
  act(() => { collapseAllNotches(); });
  expect(button("search")).toHaveAttribute("aria-expanded", "false");
});

it("toggles and drags notches open and closed via useNotchGripDrag and syncs drag state to .viewport-frame .dyn-notch", () => {
  function GripHost() {
    const [open, setOpen] = useState(false);
    const hostRef = useRef<HTMLDivElement | null>(null);
    const grip = useNotchGripDrag({
      edge: "top",
      isOpen: open,
      onOpen: () => setOpen(true),
      onClose: () => setOpen(false),
      hostRef,
    });
    return (
      <>
        <div className="viewport-frame">
          <span className="dyn-notch dyn-notch--frame" data-notch="search" data-testid="frame-notch" />
        </div>
        <div ref={hostRef} data-testid="notch-host" data-open={open}>
          <span className="dyn-notch" data-notch="search">
            <i data-testid="notch-grip" {...grip} />
          </span>
        </div>
      </>
    );
  }
  render(<GripHost />);
  const host = screen.getByTestId("notch-host");
  const frameNotch = screen.getByTestId("frame-notch");
  const grip = screen.getByTestId("notch-grip");
  expect(host).toHaveAttribute("data-open", "false");

  // Dragging downward (> 24px) opens a top notch and syncs --dyn-drag-h to the .viewport-frame notch
  fireEvent.pointerDown(grip, { pointerId: 1, clientY: 10 });
  fireEvent.pointerMove(grip, { pointerId: 1, clientY: 45 });
  expect(host.style.getPropertyValue("--dyn-drag-h")).toBe("35px");
  expect(frameNotch.style.getPropertyValue("--dyn-drag-h")).toBe("35px");
  expect(frameNotch).toHaveAttribute("data-dragging", "true");
  fireEvent.pointerUp(grip, { pointerId: 1, clientY: 45 });
  expect(host).toHaveAttribute("data-open", "true");
  expect(host.style.getPropertyValue("--dyn-drag-h")).toBe("");
  expect(frameNotch.style.getPropertyValue("--dyn-drag-h")).toBe("");
  expect(frameNotch).not.toHaveAttribute("data-dragging");

  // Clicking the grip closes the open notch
  fireEvent.click(grip);
  expect(host).toHaveAttribute("data-open", "false");
});

it("dismisses an open notch on Escape or outside pointerdown via useNotchDismiss while ignoring inside clicks", () => {
  function DismissHost() {
    const [open, setOpen] = useState(true);
    const panelRef = useRef<HTMLDivElement | null>(null);
    useNotchDismiss({ isOpen: open, onDismiss: () => setOpen(false), insideRefs: [panelRef] });
    return (
      <div>
        <div ref={panelRef} data-testid="inside">
          <button type="button" onClick={() => { /* noop */ }}>Inside</button>
        </div>
        <button type="button" data-testid="outside">Outside</button>
        <span data-testid="state">{open ? "open" : "closed"}</span>
        <button type="button" onClick={() => setOpen(true)}>Reopen</button>
      </div>
    );
  }
  render(<DismissHost />);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Inside" }));
  expect(screen.getByTestId("state")).toHaveTextContent("open");
  fireEvent.pointerDown(screen.getByTestId("outside"));
  expect(screen.getByTestId("state")).toHaveTextContent("closed");

  fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
  expect(screen.getByTestId("state")).toHaveTextContent("open");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.getByTestId("state")).toHaveTextContent("closed");
});

it("routes typed settings notch open/toggle commands and tab change notifications", () => {
  const events: string[] = [];
  function SettingsListener() {
    useSettingsNotchCommands(
      () => events.push("open"),
      () => events.push("toggle"),
    );
    return null;
  }
  const onTabChange = (event: Event) => {
    const detail = (event as CustomEvent<{ notch: NotchName; tab?: string }>).detail;
    events.push(`tab:${detail.notch}:${detail.tab ?? ""}`);
  };
  window.addEventListener(NOTCH_EVENTS.tabChange, onTabChange);
  render(<SettingsListener />);

  act(() => {
    openSettingsNotch();
    toggleSettingsNotch();
    announceNotchTabChange({ notch: "settings", tab: "filters", direction: 1 });
  });

  window.removeEventListener(NOTCH_EVENTS.tabChange, onTabChange);
  expect(events).toEqual(["open", "toggle", "tab:settings:filters"]);
});

it("leaves an inert, unlabeled copy of closing content to fade out inside the notch", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const panel = document.createElement("section");
  panel.id = "menu";
  panel.setAttribute("data-notch-panel", "settings");
  panel.setAttribute("role", "dialog");
  panel.innerHTML = '<button id="inner">Go</button>';
  leaveNotchGhost(panel, host);
  const ghost = host.querySelector(".dyn-notch-ghost");
  expect(ghost).toHaveAttribute("aria-hidden", "true");
  expect(ghost).toHaveAttribute("inert");
  expect(ghost?.querySelector("[id]")).toBeNull();
  expect(ghost).not.toHaveAttribute("data-notch-panel");
  expect(ghost).not.toHaveAttribute("role");
  expect(panel).toHaveAttribute("data-notch-panel", "settings");
  host.remove();
});

it("publishes the open panel height and account PIN height so the notch bodies grow around them", () => {
  function PinPortal({ open }: { open: boolean }) {
    const { accountTarget } = useTopFrame();
    if (!open || !accountTarget) return null;
    return createPortal(<div data-testid="pin-sheet">PIN Pad</div>, accountTarget);
  }
  function Host() {
    const [open, setOpen] = useState(true);
    return (
      <TopFrameProvider>
        <TopFrameViewport />
        <AccountPinViewport />
        <PinPortal open={open} />
        {open ? (
          <TopFramePanel name="test">
            <button type="button" onClick={() => setOpen(false)}>Close</button>
          </TopFramePanel>
        ) : null}
      </TopFrameProvider>
    );
  }
  const { container } = render(<Host />);
  const viewport = container.querySelector(".top-frame-panels")!;
  expect(viewport).toContainElement(screen.getByRole("button", { name: "Close" }));
  expect(document.documentElement.style.getPropertyValue("--dyn-panel-h")).toMatch(/px$/);
  expect(document.documentElement.style.getPropertyValue("--dyn-pin-h")).toMatch(/px$/);
  expect(screen.getByTestId("pin-sheet")).toBeInTheDocument();
  act(() => { fireEvent.click(screen.getByRole("button", { name: "Close" })); });
  expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  expect(screen.queryByTestId("pin-sheet")).not.toBeInTheDocument();
});

it("coordinates exclusive expansion, panel origin latching, and root data attributes via NotchProvider", () => {
  function ContextHarness() {
    const [searchOpen, setSearchOpen] = useState(false);
    const [activitiesOpen, setActivitiesOpen] = useState(false);
    const { activeNotch, panelOrigin, openNotch, collapseAll } = useNotchContext();

    useNotchSlot("search", {
      isOpen: searchOpen,
      onOpen: () => setSearchOpen(true),
      onClose: () => setSearchOpen(false),
    });
    useNotchSlot("activities", {
      isOpen: activitiesOpen,
      onOpen: () => setActivitiesOpen(true),
      onClose: () => setActivitiesOpen(false),
      panelOrigin: "messages",
    });

    return (
      <div>
        <span data-testid="active">{activeNotch ?? "none"}</span>
        <span data-testid="origin">{panelOrigin}</span>
        <button type="button" onClick={() => openNotch("search")}>Open Search</button>
        <button type="button" onClick={() => openNotch("activities", "messages")}>Open Messages</button>
        <button type="button" onClick={collapseAll}>Collapse All</button>
      </div>
    );
  }

  render(
    <NotchProvider>
      <ContextHarness />
    </NotchProvider>,
  );

  expect(screen.getByTestId("active")).toHaveTextContent("none");
  expect(document.documentElement).not.toHaveAttribute("data-active-notch");
  expect(document.documentElement).not.toHaveAttribute("data-notch-scrim");

  fireEvent.click(screen.getByRole("button", { name: "Open Search" }));
  expect(screen.getByTestId("active")).toHaveTextContent("search");
  expect(document.documentElement).toHaveAttribute("data-active-notch", "search");
  expect(document.documentElement).toHaveAttribute("data-notch-scrim", "true");

  fireEvent.click(screen.getByRole("button", { name: "Open Messages" }));
  expect(screen.getByTestId("active")).toHaveTextContent("activities");
  expect(screen.getByTestId("origin")).toHaveTextContent("messages");
  expect(document.documentElement).toHaveAttribute("data-active-notch", "activities");

  fireEvent.click(screen.getByRole("button", { name: "Collapse All" }));
  expect(screen.getByTestId("active")).toHaveTextContent("none");
  expect(screen.getByTestId("origin")).toHaveTextContent("messages");
  expect(document.documentElement).not.toHaveAttribute("data-active-notch");
  expect(document.documentElement).not.toHaveAttribute("data-notch-scrim");
});

it("clears the notch scrim when an open slot unmounts, and keeps it when another slot takes over", () => {
  function OpenSlot() {
    useNotchSlot("profiles", { isOpen: true, onClose: () => undefined });
    return null;
  }
  const tree = (slotKey: string | null) => (
    <NotchProvider>{slotKey ? <OpenSlot key={slotKey} /> : null}</NotchProvider>
  );
  const root = document.documentElement;
  const { rerender } = render(tree("Aaron"));
  expect(root).toHaveAttribute("data-active-notch", "profiles");
  expect(root).toHaveAttribute("data-notch-scrim", "true");

  // Switching user replaces one open PIN dialog with another in the same commit.
  rerender(tree("Electra"));
  expect(root).toHaveAttribute("data-active-notch", "profiles");
  expect(root).toHaveAttribute("data-notch-scrim", "true");

  rerender(tree(null));
  expect(root).not.toHaveAttribute("data-active-notch");
  expect(root).not.toHaveAttribute("data-notch-scrim");
});

it("renders NotchShell with standardized data-notch attributes on both host and backdrop", () => {
  function ShellDemo() {
    const [open, setOpen] = useState(false);
    return (
      <NotchProvider>
        <NotchShell
          name="search"
          isOpen={open}
          hasBadge
          className="y2k-library-search"
          onOpen={() => setOpen(true)}
          onClose={() => setOpen(false)}
          data-testid="shell-host"
        >
          <button type="button" onClick={() => setOpen((prev) => !prev)}>Toggle Shell</button>
        </NotchShell>
      </NotchProvider>
    );
  }

  render(<ShellDemo />);
  const host = screen.getByTestId("shell-host");
  expect(host).toHaveAttribute("data-notch-slot", "search");
  expect(host).toHaveAttribute("data-notch-edge", "top");
  expect(host).toHaveAttribute("data-notch-align", "left");
  expect(host).toHaveAttribute("data-notch-open", "false");
  expect(host).toHaveAttribute("data-notch-has-badge", "true");

  const backdrop = host.querySelector(".dyn-notch");
  expect(backdrop).toHaveAttribute("data-notch-slot", "search");
  expect(backdrop).toHaveAttribute("data-notch-edge", "top");
  expect(backdrop).toHaveAttribute("data-notch-align", "left");
  expect(backdrop).toHaveAttribute("data-notch-open", "false");

  fireEvent.click(screen.getByRole("button", { name: "Toggle Shell" }));
  expect(host).toHaveAttribute("data-notch-open", "true");
  expect(backdrop).toHaveAttribute("data-notch-open", "true");
});

it("renders NotchPanel inside TopFrameViewport with dialog semantics, heading, and close button", () => {
  function PanelDemo() {
    const [open, setOpen] = useState(true);
    return (
      <TopFrameProvider>
        <TopFrameViewport />
        {open ? (
          <NotchPanel
            notch="activities"
            panelName="activities-demo"
            id="demo-panel"
            className="frame-panel--demo"
            title="Activities"
            dialogLabel="Activities dialog"
            closeLabel="Close Activities"
            onClose={() => setOpen(false)}
          >
            <p>Panel content</p>
          </NotchPanel>
        ) : null}
      </TopFrameProvider>
    );
  }

  render(<PanelDemo />);
  const dialog = screen.getByRole("dialog", { name: "Activities dialog" });
  expect(dialog).toHaveAttribute("data-notch-panel", "activities");
  expect(dialog).toHaveAttribute("data-notch-panel-open", "true");
  expect(screen.getByText("Panel content")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Close Activities" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("drags collapsed notches anywhere on the screen, persists normalized free positions to localStorage, and resets cleanly", () => {
  window.localStorage.clear();

  function RepositionDemo() {
    const { hasCustomPositions, resetNotchPositions } = useNotchContext();
    return (
      <>
        <div className="viewport-frame">
          <span className="dyn-notch dyn-notch--frame" data-notch="search" data-testid="search-frame" />
        </div>
        <TopFrameViewport />
        <NotchShell
          name="search"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="search-shell"
        >
          <button type="button">Search</button>
        </NotchShell>
        <NotchShell
          name="settings"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="settings-shell"
        >
          <button type="button">Settings</button>
        </NotchShell>
        <span data-testid="custom-flag">{String(hasCustomPositions)}</span>
        <button type="button" onClick={resetNotchPositions}>Reset Layout</button>
      </>
    );
  }

  render(
    <TopFrameProvider>
      <RepositionDemo />
    </TopFrameProvider>,
  );

  const searchShell = screen.getByTestId("search-shell");
  const searchFrame = screen.getByTestId("search-frame");
  const settingsShell = screen.getByTestId("settings-shell");

  expect(searchShell).toHaveAttribute("data-notch-edge", "top");
  expect(searchShell).toHaveAttribute("data-notch-align", "left");
  expect(searchShell).not.toHaveAttribute("data-notch-free");
  expect(settingsShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(settingsShell).toHaveAttribute("data-notch-align", "left");
  expect(screen.getByTestId("custom-flag")).toHaveTextContent("false");

  // Drag Search freely into the lower-center area of the screen — both shell and frame move live and stay where dropped!
  fireEvent.pointerDown(searchShell, { pointerId: 10, clientX: 40, clientY: 20, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 10, clientX: 512, clientY: 500 });
  expect(searchShell).toHaveAttribute("data-repositioning", "true");
  expect(searchShell).toHaveAttribute("data-reposition-edge", "floating");
  expect(searchShell.style.getPropertyValue("--dyn-reposition-x")).toBe("472px");
  expect(searchShell.style.getPropertyValue("--dyn-reposition-y")).toBe("480px");
  expect(searchFrame).toHaveAttribute("data-repositioning", "true");
  expect(searchFrame).toHaveAttribute("data-reposition-edge", "floating");
  expect(searchFrame.style.getPropertyValue("--dyn-reposition-x")).toBe("472px");
  expect(searchFrame.style.getPropertyValue("--dyn-reposition-y")).toBe("480px");
  fireEvent.pointerUp(window, { pointerId: 10, clientX: 512, clientY: 500 });

  expect(searchShell).not.toHaveAttribute("data-repositioning");
  expect(searchShell).not.toHaveAttribute("data-reposition-edge");
  expect(searchFrame).not.toHaveAttribute("data-repositioning");
  expect(searchFrame).not.toHaveAttribute("data-reposition-edge");
  expect(searchFrame.style.getPropertyValue("--dyn-reposition-x")).toBe("");
  expect(searchShell).toHaveAttribute("data-notch-free", "true");
  expect(searchShell).toHaveAttribute("data-notch-surface", "floating");
  expect(searchShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(searchShell).toHaveAttribute("data-notch-align", "center");
  expect(Number(searchShell.style.getPropertyValue("--notch-x"))).toBeGreaterThan(0.4);
  expect(Number(searchShell.style.getPropertyValue("--notch-y"))).toBeGreaterThan(0.5);
  expect(screen.getByTestId("custom-flag")).toHaveTextContent("true");

  // Settings can independently be dragged anywhere else without snapping or swapping Search away
  fireEvent.pointerDown(settingsShell, { pointerId: 11, clientX: 40, clientY: 700, button: 0, pointerType: "touch" });
  fireEvent.pointerMove(window, { pointerId: 11, clientX: 820, clientY: 220 });
  fireEvent.pointerUp(window, { pointerId: 11, clientX: 820, clientY: 220 });

  expect(settingsShell).toHaveAttribute("data-notch-free", "true");
  expect(settingsShell).toHaveAttribute("data-notch-surface", "floating");
  expect(settingsShell).toHaveAttribute("data-notch-edge", "top");
  expect(settingsShell).toHaveAttribute("data-notch-align", "right");
  expect(searchShell).toHaveAttribute("data-notch-free", "true");
  expect(searchShell).toHaveAttribute("data-notch-align", "center");

  // Stored JSON preserves free normalized coordinates
  const storedRaw = window.localStorage.getItem("electra:notch-positions:v1");
  expect(storedRaw).toBeTruthy();
  const stored = JSON.parse(storedRaw ?? "{}") as Record<string, { x?: number; y?: number; surfaceEdge?: string }>;
  expect(stored.search?.surfaceEdge).toBe("floating");
  expect(stored.settings?.surfaceEdge).toBe("floating");

  // Reset restores defaults and clears localStorage
  fireEvent.click(screen.getByRole("button", { name: "Reset Layout" }));
  expect(searchShell).not.toHaveAttribute("data-notch-free");
  expect(searchShell).toHaveAttribute("data-notch-edge", "top");
  expect(searchShell).toHaveAttribute("data-notch-align", "left");
  expect(settingsShell).not.toHaveAttribute("data-notch-free");
  expect(settingsShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(settingsShell).toHaveAttribute("data-notch-align", "left");
  expect(screen.getByTestId("custom-flag")).toHaveTextContent("false");
});

it("supports live 4-edge concave fillets and drops cleanly onto any edge or open floating point with real geometry", () => {
  window.localStorage.clear();

  function BorderSlideDemo() {
    return (
      <>
        <div className="viewport-frame">
          <span className="dyn-notch dyn-notch--frame" data-notch="search" data-testid="border-search-frame" />
        </div>
        <NotchShell
          name="search"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="border-search-shell"
        >
          <button type="button">Search</button>
        </NotchShell>
      </>
    );
  }

  render(
    <TopFrameProvider>
      <BorderSlideDemo />
    </TopFrameProvider>,
  );

  const shell = screen.getByTestId("border-search-shell");
  const frame = screen.getByTestId("border-search-frame");

  // Simulate a real 1024x768 browser layout where Search starts at top-left (7, 2, 78x57)
  vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({
    left: 7,
    top: 2,
    width: 78,
    height: 57,
    right: 85,
    bottom: 59,
    x: 7,
    y: 2,
    toJSON: () => ({}),
  });

  fireEvent.pointerDown(shell, { pointerId: 21, clientX: 46, clientY: 30, button: 0, pointerType: "mouse" });

  // Slide horizontally right along the top border -> stays fused to top edge with center alignment
  fireEvent.pointerMove(window, { pointerId: 21, clientX: 500, clientY: 34 });
  expect(shell).toHaveAttribute("data-reposition-edge", "top");
  expect(shell).toHaveAttribute("data-reposition-align", "center");
  expect(frame).toHaveAttribute("data-reposition-edge", "top");
  expect(frame).toHaveAttribute("data-reposition-align", "center");
  expect(shell.style.getPropertyValue("--dyn-reposition-y")).toBe("4px");
  expect(frame.style.getPropertyValue("--dyn-reposition-y")).toBe("4px");
  expect(shell.style.getPropertyValue("--dyn-reposition-x")).toBe(
    frame.style.getPropertyValue("--dyn-reposition-x"),
  );

  // Pull just 30px down off the top edge -> moves immediately 1:1 off the edge with no sticky dead zone
  fireEvent.pointerMove(window, { pointerId: 21, clientX: 500, clientY: 60 });
  expect(shell).toHaveAttribute("data-reposition-edge", "floating");
  expect(frame).toHaveAttribute("data-reposition-edge", "floating");
  expect(shell.style.getPropertyValue("--dyn-reposition-y")).toBe("30px");
  expect(frame.style.getPropertyValue("--dyn-reposition-y")).toBe("30px");

  // Slide down the left frame edge -> stays fused to left edge and commits as left-docked on drop
  fireEvent.pointerMove(window, { pointerId: 21, clientX: 46, clientY: 320 });
  expect(shell).toHaveAttribute("data-reposition-edge", "left");
  expect(frame).toHaveAttribute("data-reposition-edge", "left");
  expect(shell.style.getPropertyValue("--dyn-reposition-y")).toBe("290px");
  expect(frame.style.getPropertyValue("--dyn-reposition-y")).toBe("290px");

  fireEvent.pointerUp(window, { pointerId: 21, clientX: 46, clientY: 320 });
  expect(shell).toHaveAttribute("data-notch-free", "true");
  expect(shell).toHaveAttribute("data-notch-surface", "left");
  expect(shell).toHaveAttribute("data-notch-edge", "top");
  expect(shell).toHaveAttribute("data-notch-align", "left");
  expect(shell.style.getPropertyValue("--notch-x")).toBe("0");
  expect(Number(shell.style.getPropertyValue("--notch-y"))).toBeGreaterThan(0.35);
});

it("merges notches on drag-over drop, expands the unified island, peels members back out, and resets cleanly", () => {
  window.localStorage.clear();

  function mockRect(el: HTMLElement, left: number, top: number, width: number, height: number) {
    return vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  }

  function MergeDemo() {
    const [searchOpen, setSearchOpen] = useState(false);
    const { hasCustomPositions, groups, resetNotchPositions } = useNotchContext();
    useNotchSlot("search", {
      isOpen: searchOpen,
      onOpen: () => setSearchOpen(true),
      onClose: () => setSearchOpen(false),
    });
    return (
      <>
        <FrameEffect />
        <NotchShell
          name="search"
          isOpen={searchOpen}
          onOpen={() => setSearchOpen(true)}
          onClose={() => setSearchOpen(false)}
          data-testid="merge-search-shell"
        >
          <button type="button" onClick={() => setSearchOpen((v) => !v)}>Search</button>
        </NotchShell>
        <NotchShell
          name="activities"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="merge-activities-shell"
        >
          <button type="button">Activities</button>
        </NotchShell>
        <NotchShell
          name="add"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="merge-add-shell"
        >
          <button type="button">Add</button>
        </NotchShell>
        <span data-testid="merge-groups">{JSON.stringify(groups)}</span>
        <span data-testid="merge-custom">{String(hasCustomPositions)}</span>
        <button type="button" onClick={resetNotchPositions}>Reset Merged</button>
      </>
    );
  }

  const { container } = render(
    <TopFrameProvider>
      <MergeDemo />
    </TopFrameProvider>,
  );

  const searchShell = screen.getByTestId("merge-search-shell");
  const activitiesShell = screen.getByTestId("merge-activities-shell");
  const addShell = screen.getByTestId("merge-add-shell");
  const searchFrame = container.querySelector<HTMLElement>('.viewport-frame .dyn-notch--frame[data-notch="search"]')!;
  const activitiesFrame = container.querySelector<HTMLElement>('.viewport-frame .dyn-notch--frame[data-notch="activities"]')!;
  const addFrame = container.querySelector<HTMLElement>('.viewport-frame .dyn-notch--frame[data-notch="add"]')!;

  mockRect(searchShell, 10, 4, 78, 56);
  mockRect(activitiesShell, 470, 4, 84, 56);
  mockRect(addShell, 930, 4, 78, 56);

  // 1. Drag Search over Activities -> magnetic target glow appears, dropping fuses them into one group
  fireEvent.pointerDown(searchShell, { pointerId: 30, clientX: 48, clientY: 32, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 30, clientX: 505, clientY: 32 });
  expect(searchShell).toHaveAttribute("data-merge-ready", "true");
  expect(activitiesShell).toHaveAttribute("data-merge-target", "true");
  expect(activitiesFrame).toHaveAttribute("data-merge-target", "true");

  fireEvent.pointerUp(window, { pointerId: 30, clientX: 505, clientY: 32 });

  expect(screen.getByTestId("merge-groups")).toHaveTextContent(JSON.stringify([["activities", "search"]]));
  expect(screen.getByTestId("merge-custom")).toHaveTextContent("true");
  expect(activitiesShell).toHaveAttribute("data-notch-merged", "true");
  expect(activitiesShell).toHaveAttribute("data-notch-group-leader", "activities");
  expect(activitiesShell).toHaveAttribute("data-notch-group-index", "0");
  expect(searchShell).toHaveAttribute("data-notch-merged", "true");
  expect(searchShell).toHaveAttribute("data-notch-group-leader", "activities");
  expect(searchShell).toHaveAttribute("data-notch-group-index", "1");
  expect(searchShell).toHaveAttribute("data-notch-align", "center");

  // Only the leader renders the unified .dyn-notch--frame with combined --notch-group-w; follower frame hides
  expect(activitiesFrame).toHaveAttribute("data-notch-merged-leader", "true");
  expect(activitiesFrame).not.toHaveAttribute("data-notch-merged-hidden");
  expect(activitiesFrame.style.getPropertyValue("--notch-group-w")).toContain("--frame-activities-width");
  expect(activitiesFrame.style.getPropertyValue("--notch-group-w")).toContain("--frame-search-rest-w");
  expect(searchFrame).toHaveAttribute("data-notch-merged-hidden", "true");

  // Persisted to localStorage
  expect(JSON.parse(window.localStorage.getItem("electra:notch-groups:v1") ?? "[]")).toEqual([
    ["activities", "search"],
  ]);

  // 2. Clicking the follower (Search) opens Search inline, sets data-group-active="search" on the leader frame, and occludes sibling Activities
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(activitiesFrame).toHaveAttribute("data-group-active", "search");
  expect(activitiesShell).toHaveAttribute("data-notch-group-occluded", "true");
  expect(searchShell).not.toHaveAttribute("data-notch-group-occluded");
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(activitiesFrame).not.toHaveAttribute("data-group-active");
  expect(activitiesShell).not.toHaveAttribute("data-notch-group-occluded");

  // 3. Drag a 3rd notch (Add) onto the merged island -> appends Add to the same group
  fireEvent.pointerDown(addShell, { pointerId: 31, clientX: 960, clientY: 32, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 31, clientX: 505, clientY: 32 });
  expect(addShell).toHaveAttribute("data-merge-ready", "true");
  fireEvent.pointerUp(window, { pointerId: 31, clientX: 505, clientY: 32 });

  expect(screen.getByTestId("merge-groups")).toHaveTextContent(JSON.stringify([["activities", "search", "add"]]));
  expect(addFrame).toHaveAttribute("data-notch-merged-hidden", "true");

  // 4. Drag the leader (Activities) away into open space -> peels out cleanly and promotes Search as leader at the island's anchor
  fireEvent.pointerDown(activitiesShell, { pointerId: 32, clientX: 505, clientY: 32, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 32, clientX: 240, clientY: 420 });
  fireEvent.pointerUp(window, { pointerId: 32, clientX: 240, clientY: 420 });

  expect(screen.getByTestId("merge-groups")).toHaveTextContent(JSON.stringify([["search", "add"]]));
  expect(activitiesShell).not.toHaveAttribute("data-notch-merged");
  expect(activitiesShell).toHaveAttribute("data-notch-free", "true");
  expect(activitiesFrame).not.toHaveAttribute("data-notch-merged-leader");
  expect(activitiesFrame).not.toHaveAttribute("data-notch-merged-hidden");

  // Search was promoted to leader and kept the center top-edge anchor where the island sat
  expect(searchShell).toHaveAttribute("data-notch-group-leader", "search");
  expect(searchShell).toHaveAttribute("data-notch-align", "center");
  expect(searchFrame).toHaveAttribute("data-notch-merged-leader", "true");
  expect(searchFrame).not.toHaveAttribute("data-notch-merged-hidden");
  expect(addFrame).toHaveAttribute("data-notch-merged-hidden", "true");

  // 5. Reset clears all groups and restores defaults
  fireEvent.click(screen.getByRole("button", { name: "Reset Merged" }));
  expect(screen.getByTestId("merge-groups")).toHaveTextContent("[]");
  expect(screen.getByTestId("merge-custom")).toHaveTextContent("false");
  expect(window.localStorage.getItem("electra:notch-groups:v1")).toBeNull();
  expect(searchShell).not.toHaveAttribute("data-notch-merged");
  expect(searchShell).toHaveAttribute("data-notch-align", "left");
});

it("smoothly morphs on drag proximity and opens the expanded multi-notch container view with live switching and ungroup", async () => {
  window.localStorage.clear();

  function mockRect(el: HTMLElement, left: number, top: number, width: number, height: number) {
    return vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  }

  function MultiNotchDemo() {
    const [searchOpen, setSearchOpen] = useState(false);
    const [activitiesOpen, setActivitiesOpen] = useState(false);
    const { groups } = useNotchContext();

    useNotchSlot("search", {
      isOpen: searchOpen,
      onOpen: () => setSearchOpen(true),
      onClose: () => setSearchOpen(false),
    });
    useNotchSlot("activities", {
      isOpen: activitiesOpen,
      onOpen: () => setActivitiesOpen(true),
      onClose: () => setActivitiesOpen(false),
    });

    return (
      <>
        <FrameEffect />
        <TopFrameViewport />
        <NotchShell
          name="search"
          isOpen={searchOpen}
          onOpen={() => setSearchOpen(true)}
          onClose={() => setSearchOpen(false)}
          data-testid="morph-search-shell"
        >
          <button type="button" onClick={() => setSearchOpen((v) => !v)}>Search</button>
        </NotchShell>
        <NotchShell
          name="activities"
          isOpen={activitiesOpen}
          onOpen={() => setActivitiesOpen(true)}
          onClose={() => setActivitiesOpen(false)}
          data-testid="morph-activities-shell"
        >
          <button type="button" onClick={() => setActivitiesOpen((v) => !v)}>Activities</button>
        </NotchShell>
        <span data-testid="morph-groups">{JSON.stringify(groups)}</span>
      </>
    );
  }

  const { container } = render(
    <TopFrameProvider>
      <MultiNotchDemo />
    </TopFrameProvider>,
  );

  const searchShell = screen.getByTestId("morph-search-shell");
  const activitiesShell = screen.getByTestId("morph-activities-shell");
  const activitiesFrame = container.querySelector<HTMLElement>(
    '.viewport-frame .dyn-notch--frame[data-notch="activities"]',
  )!;

  mockRect(searchShell, 10, 4, 78, 56);
  mockRect(activitiesShell, 470, 4, 84, 56);

  // 1. Drag Search into the approach field (~60px gap from Activities, before lock zone)
  fireEvent.pointerDown(searchShell, { pointerId: 40, clientX: 49, clientY: 32, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 40, clientX: 371, clientY: 32 });

  expect(activitiesFrame).toHaveAttribute("data-merge-morphing", "true");
  expect(activitiesFrame).toHaveAttribute("data-merge-side", "before");
  expect(Number(activitiesFrame.style.getPropertyValue("--notch-morph-progress"))).toBeGreaterThan(0);
  expect(Number(activitiesFrame.style.getPropertyValue("--notch-morph-progress"))).toBeLessThan(1);
  const preview = screen.getByTestId("multi-notch-morph-preview");
  expect(preview).toHaveAttribute("data-merge-locked", "false");
  expect(preview).toHaveTextContent("Drag closer");

  // 2. Drag closer into the lock zone -> preview locks and target morph progress reaches 1
  fireEvent.pointerMove(window, { pointerId: 40, clientX: 430, clientY: 32 });
  expect(preview).toHaveAttribute("data-merge-locked", "true");
  expect(preview).toHaveTextContent("Release to combine");
  expect(activitiesFrame).toHaveAttribute("data-merge-target", "true");
  expect(activitiesFrame.style.getPropertyValue("--notch-morph-progress")).toBe("1");

  // 3. Release -> fuses both notches and smoothly expands the multi-notch container overview
  fireEvent.pointerUp(window, { pointerId: 40, clientX: 430, clientY: 32 });
  expect(screen.getByTestId("morph-groups")).toHaveTextContent(
    JSON.stringify([["activities", "search"]]),
  );
  expect(activitiesFrame).toHaveAttribute("data-multi-notch-expanded", "true");
  expect(document.documentElement).toHaveAttribute("data-multi-notch-expanded", "activities");

  const multiContainer = screen.getByTestId("multi-notch-container");
  expect(multiContainer).toHaveTextContent("Combined Notches");
  expect(screen.getByRole("button", { name: "Open Activities" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open Search" })).toBeInTheDocument();

  // 4. Opening a notch from the expanded container opens it and reveals the live multi-notch switcher
  fireEvent.click(screen.getByRole("button", { name: "Open Search" }));
  expect(searchShell).toHaveAttribute("data-notch-open", "true");
  const switcher = screen.getByTestId("multi-notch-switcher");
  expect(switcher).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");

  // Switch directly to Activities inside the same combined container
  fireEvent.click(screen.getByRole("tab", { name: "Activities" }));
  expect(activitiesShell).toHaveAttribute("data-notch-open", "true");
  expect(searchShell).toHaveAttribute("data-notch-open", "false");
  expect(screen.getByRole("tab", { name: "Activities" })).toHaveAttribute("aria-selected", "true");

  // Jump back to the Combined Notches overview via the All button and ungroup cleanly
  fireEvent.click(screen.getByRole("button", { name: "Combined notches overview" }));
  expect(screen.getByTestId("multi-notch-container")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Ungroup" }));
  expect(screen.getByTestId("morph-groups")).toHaveTextContent("[]");
  expect(document.documentElement).not.toHaveAttribute("data-multi-notch-expanded");
  await waitFor(() => {
    expect(screen.queryByTestId("multi-notch-container")).not.toBeInTheDocument();
  });
});

it("renders precision visual magnetic snapping guides when dragging a notch near another and clears them on drop", async () => {
  window.localStorage.clear();

  function mockRect(el: HTMLElement, left: number, top: number, width: number, height: number) {
    return vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  }

  function SnapGuidesDemo() {
    return (
      <>
        <FrameEffect />
        <TopFrameViewport />
        <NotchShell
          name="search"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="snap-search-shell"
        >
          <button type="button">Search</button>
        </NotchShell>
        <NotchShell
          name="activities"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="snap-activities-shell"
        >
          <button type="button">Activities</button>
        </NotchShell>
      </>
    );
  }

  render(
    <TopFrameProvider>
      <SnapGuidesDemo />
    </TopFrameProvider>,
  );

  const searchShell = screen.getByTestId("snap-search-shell");
  const activitiesShell = screen.getByTestId("snap-activities-shell");

  mockRect(searchShell, 10, 4, 78, 56);
  mockRect(activitiesShell, 470, 4, 84, 56);

  // Idle: no snapping guides in DOM
  expect(screen.queryByTestId("notch-snap-guides")).not.toBeInTheDocument();

  // 1. Approach from the left -> renders soft landing pocket & liquid bridge without centerline ticks or alignment lines
  fireEvent.pointerDown(searchShell, { pointerId: 50, clientX: 49, clientY: 32, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 50, clientX: 360, clientY: 64 });

  const guides = screen.getByTestId("notch-snap-guides");
  expect(guides).toHaveAttribute("data-side", "before");
  expect(guides).toHaveAttribute("data-locked", "false");
  expect(screen.queryByTestId("notch-snap-datum")).not.toBeInTheDocument();
  expect(screen.queryByTestId("notch-snap-seam")).not.toBeInTheDocument();

  const bay = screen.getByTestId("notch-snap-bay");
  // Flush against left edge of Activities (470 - 78 = 392)
  expect(bay).toHaveAttribute("x", "392");
  expect(bay).toHaveAttribute("y", "4");
  expect(bay).toHaveAttribute("width", "78");
  expect(bay).toHaveAttribute("height", "56");
  expect(screen.getByTestId("notch-snap-bridge")).toBeInTheDocument();

  // 2. Enter the magnetic lock zone -> switches cleanly to locked state
  fireEvent.pointerMove(window, { pointerId: 50, clientX: 430, clientY: 32 });
  expect(guides).toHaveAttribute("data-locked", "true");

  // 3. Cross to the right ("after") side of Activities -> pocket flips flush to right side (470 + 84 = 554)
  fireEvent.pointerMove(window, { pointerId: 50, clientX: 590, clientY: 32 });
  expect(guides).toHaveAttribute("data-side", "after");
  expect(screen.getByTestId("notch-snap-bay")).toHaveAttribute("x", "554");

  // 4. Release -> overlay cleanly disappears
  fireEvent.pointerUp(window, { pointerId: 50, clientX: 590, clientY: 32 });
  await waitFor(() => {
    expect(screen.queryByTestId("notch-snap-guides")).not.toBeInTheDocument();
  });
});

it("triggers Web Audio API oscillator cues and haptic vibration on magnetic snap, merge, and ungroup while honoring mute", () => {
  window.localStorage.clear();
  resetNotchTactileAudioThrottle();

  const startedOscillators: Array<{ type: OscillatorType; startHz: number; endHz: number }> = [];
  const createBiquadFilterSpy = vi.fn(() => ({
    type: "lowpass" as BiquadFilterType,
    frequency: { setValueAtTime: vi.fn() },
    connect: vi.fn(),
  }));

  const mockAudioContext = {
    currentTime: 1.5,
    state: "running" as AudioContextState,
    destination: {},
    resume: vi.fn(async () => {}),
    createBiquadFilter: createBiquadFilterSpy,
    createGain: vi.fn(() => ({
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      const record = { type: "sine" as OscillatorType, startHz: 0, endHz: 0 };
      const osc = {
        get type() {
          return record.type;
        },
        set type(next: OscillatorType) {
          record.type = next;
        },
        frequency: {
          setValueAtTime: vi.fn((hz: number) => {
            record.startHz = hz;
          }),
          exponentialRampToValueAtTime: vi.fn((hz: number) => {
            record.endHz = hz;
          }),
        },
        connect: vi.fn(),
        start: vi.fn(() => {
          startedOscillators.push({ ...record });
        }),
        stop: vi.fn(),
      };
      return osc;
    }),
  };

  const vibrateSpy = vi.fn(() => true);
  const audioWindow = window as Window & { _sharedAudioContext?: AudioContext };
  const prevSharedCtx = audioWindow._sharedAudioContext;
  const prevVibrate = navigator.vibrate;

  audioWindow._sharedAudioContext = mockAudioContext as unknown as AudioContext;
  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    value: vibrateSpy,
  });

  function mockRect(el: HTMLElement, left: number, top: number, width: number, height: number) {
    return vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  }

  function TactileDemo() {
    return (
      <>
        <FrameEffect />
        <TopFrameViewport />
        <NotchShell
          name="search"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="tactile-search"
        >
          <button type="button">Search</button>
        </NotchShell>
        <NotchShell
          name="activities"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="tactile-activities"
        >
          <button type="button">Activities</button>
        </NotchShell>
      </>
    );
  }

  try {
    render(
      <TopFrameProvider>
        <TactileDemo />
      </TopFrameProvider>,
    );

    const searchShell = screen.getByTestId("tactile-search");
    const activitiesShell = screen.getByTestId("tactile-activities");
    mockRect(searchShell, 10, 4, 78, 56);
    mockRect(activitiesShell, 470, 4, 84, 56);

    // 1. Align vertically in approach field -> subtle align tick (2 oscillators + 6ms haptic)
    fireEvent.pointerDown(searchShell, { pointerId: 60, clientX: 49, clientY: 32, button: 0, pointerType: "mouse" });
    fireEvent.pointerMove(window, { pointerId: 60, clientX: 371, clientY: 32 });
    expect(vibrateSpy).toHaveBeenCalledWith(6);
    expect(startedOscillators.length).toBe(2);

    // 2. Enter magnetic snap lock zone -> filtered snap thump + fifth shimmer + double-tap haptic
    fireEvent.pointerMove(window, { pointerId: 60, clientX: 430, clientY: 32 });
    expect(vibrateSpy).toHaveBeenCalledWith([10, 14, 14]);
    expect(createBiquadFilterSpy).toHaveBeenCalled();
    expect(startedOscillators.length).toBe(4);

    // 3. Release to merge -> weighted 3-voice harmonic bloom + firm merge haptic pattern
    fireEvent.pointerUp(window, { pointerId: 60, clientX: 430, clientY: 32 });
    expect(vibrateSpy).toHaveBeenCalledWith([14, 22, 24]);
    expect(startedOscillators.length).toBe(7);

    // 4. Ungroup -> downward release oscillators + 10ms release haptic
    fireEvent.click(screen.getByRole("button", { name: "Ungroup" }));
    expect(vibrateSpy).toHaveBeenCalledWith(10);
    expect(startedOscillators.length).toBe(9);

    // 5. Explicit mute ("off") suppresses oscillator playback while keeping interactions safe
    const countBeforeMute = startedOscillators.length;
    window.localStorage.setItem(XMB_SOUND_STORAGE_KEY, "off");
    resetNotchTactileAudioThrottle();
    fireEvent.pointerDown(searchShell, { pointerId: 61, clientX: 49, clientY: 32, button: 0, pointerType: "mouse" });
    fireEvent.pointerMove(window, { pointerId: 61, clientX: 430, clientY: 32 });
    fireEvent.pointerUp(window, { pointerId: 61, clientX: 430, clientY: 32 });
    expect(startedOscillators.length).toBe(countBeforeMute);
  } finally {
    audioWindow._sharedAudioContext = prevSharedCtx;
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: prevVibrate,
    });
  }
});

it("resolves overlapping merged groups cleanly and self-heals colliding stored layouts on mount", () => {
  window.localStorage.clear();

  // Reproduce two separate merged groups colliding on the top edge:
  // Group A = [settings, add, search] (14.45rem) & Group B = [activities, profiles] (14.55rem)
  const collidingGroups: NotchGroupsList = [
    ["settings", "add", "search"],
    ["activities", "profiles"],
  ];
  const collidingPositions: NotchPositionsMap = {
    ...DEFAULT_NOTCH_POSITIONS,
    settings: buildFreeNotchPosition(0.55, 0, "top"),
    activities: { edge: "top", align: "center" },
  };

  // 1. Pure resolver separates the two overlapping groups on desktop without moving priorityLeader
  const resolved = resolveNotchIslandCollisions(
    collidingPositions,
    collidingGroups,
    "settings",
    { vw: 1024, vh: 768, remPx: 16 },
  );
  expect(resolved).not.toBe(collidingPositions);
  expect(resolved.settings).toEqual(collidingPositions.settings);
  // Activities group shifted clear of settings group on the same edge or opposite edge
  expect(resolved.activities).not.toEqual(collidingPositions.activities);
  // Running resolver again on the resolved layout is an exact no-op (zero collisions remain)
  expect(
    resolveNotchIslandCollisions(resolved, collidingGroups, "settings", {
      vw: 1024,
      vh: 768,
      remPx: 16,
    }),
  ).toBe(resolved);

  // 2. On a narrow desktop viewport where two wide merged groups cannot fit side-by-side on top,
  // the colliding group cleanly moves to the bottom edge instead of overlapping
  const narrowResolved = resolveNotchIslandCollisions(
    collidingPositions,
    collidingGroups,
    "settings",
    { vw: 420, vh: 768, remPx: 16 },
  );
  expect(narrowResolved.settings.edge).toBe("top");
  expect(narrowResolved.activities.edge).toBe("bottom");

  // 3. NotchProvider self-heals overlapping stored state on initial load
  saveStoredNotchGroups(collidingGroups);
  saveStoredNotchPositions(collidingPositions);

  function StoredLayoutProbe() {
    const { getNotchPosition } = useNotchContext();
    return (
      <>
        <span data-testid="healed-settings">{JSON.stringify(getNotchPosition("settings"))}</span>
        <span data-testid="healed-activities">{JSON.stringify(getNotchPosition("activities"))}</span>
      </>
    );
  }

  render(
    <NotchProvider>
      <StoredLayoutProbe />
    </NotchProvider>,
  );

  const healedActivities = JSON.parse(
    screen.getByTestId("healed-activities").textContent ?? "{}",
  );
  expect(healedActivities).not.toEqual(collidingPositions.activities);
});

it("scopes panel-dock CSS custom properties and syncs data-group-active onto merged NotchShell hosts", () => {
  window.localStorage.clear();

  const groups: NotchGroupsList = [["settings", "add", "search"]];
  const positions: NotchPositionsMap = {
    ...DEFAULT_NOTCH_POSITIONS,
    settings: buildFreeNotchPosition(0.75, 0, "top"),
  };
  const meta = getNotchGroupMeta(groups, positions, "settings");
  const panelVars = getNotchPanelStyleVars(meta);

  expect(panelVars).toEqual({
    "--panel-notch-x": "0.75",
    "--panel-notch-y": "0",
    "--panel-notch-group-w":
      "calc(var(--frame-filter-width, 4.75rem) + var(--frame-create-rest-w, 4.85rem) + var(--frame-search-rest-w, 4.85rem))",
  });
  // Must never emit --notch-x / --notch-member-offset-* that could inherit into child notches
  expect(panelVars?.["--notch-x"]).toBeUndefined();
  expect(panelVars?.["--notch-member-offset-left"]).toBeUndefined();

  saveStoredNotchGroups(groups);
  saveStoredNotchPositions(positions);

  function MergedActiveProbe() {
    const [settingsOpen, setSettingsOpen] = useState(false);
    useNotchSlot("settings", {
      isOpen: settingsOpen,
      onOpen: () => setSettingsOpen(true),
      onClose: () => setSettingsOpen(false),
    });
    return (
      <>
        <FrameEffect />
        <NotchShell
          name="settings"
          isOpen={settingsOpen}
          onOpen={() => setSettingsOpen(true)}
          onClose={() => setSettingsOpen(false)}
          data-testid="synced-settings"
        >
          <button type="button" onClick={() => setSettingsOpen(true)}>Open Settings</button>
        </NotchShell>
        <NotchShell
          name="add"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="synced-add"
        >
          <button type="button">Add</button>
        </NotchShell>
      </>
    );
  }

  const { container } = render(
    <TopFrameProvider>
      <MergedActiveProbe />
    </TopFrameProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Open Settings" }));
  const settingsShell = screen.getByTestId("synced-settings");
  const addShell = screen.getByTestId("synced-add");
  const settingsFrame = container.querySelector<HTMLElement>(
    '.viewport-frame .dyn-notch--frame[data-notch="settings"]',
  )!;

  expect(settingsFrame).toHaveAttribute("data-group-active", "settings");
  expect(settingsShell).toHaveAttribute("data-group-active", "settings");
  expect(addShell).toHaveAttribute("data-group-active", "settings");
});

it("applies compact mobile notch collision spacing on phone landscape dimensions just like portrait phones", () => {
  window.localStorage.clear();

  const collidingGroups: NotchGroupsList = [
    ["settings", "add", "search"],
    ["activities", "profiles"],
  ];

  // Adjacent placement where compact mobile islands fit without overlap, while wider desktop islands collide
  const borderlinePositions: NotchPositionsMap = {
    ...DEFAULT_NOTCH_POSITIONS,
    settings: buildFreeNotchPosition(0.5, 0, "top"),
    activities: { edge: "top", align: "left", free: { x: 0.23, y: 0, surfaceEdge: "top" } },
  };

  // Phone landscape (844x390): uses compact mobile notch widths, so both islands clear without shifting
  expect(
    resolveNotchIslandCollisions(
      borderlinePositions,
      collidingGroups,
      "settings",
      { vw: 844, vh: 390, remPx: 16 },
    ),
  ).toBe(borderlinePositions);

  // Same 844px width at taller desktop height (844x768): wider desktop notch widths collide and get separated
  const desktopSeparated = resolveNotchIslandCollisions(
    borderlinePositions,
    collidingGroups,
    "settings",
    { vw: 844, vh: 768, remPx: 16 },
  );
  expect(desktopSeparated).not.toBe(borderlinePositions);
  expect(desktopSeparated.activities).not.toEqual(borderlinePositions.activities);

  // Overlapping groups in phone landscape still separate cleanly and are idempotent on re-run
  const overlappingLandscape: NotchPositionsMap = {
    ...DEFAULT_NOTCH_POSITIONS,
    settings: buildFreeNotchPosition(0.5, 0, "top"),
    activities: { edge: "top", align: "center" },
  };
  const resolvedLandscape = resolveNotchIslandCollisions(
    overlappingLandscape,
    collidingGroups,
    "settings",
    { vw: 844, vh: 390, remPx: 16 },
  );
  expect(resolvedLandscape).not.toBe(overlappingLandscape);
  expect(resolvedLandscape.settings).toEqual(overlappingLandscape.settings);
  expect(resolvedLandscape.activities).not.toEqual(overlappingLandscape.activities);
  expect(
    resolveNotchIslandCollisions(resolvedLandscape, collidingGroups, "settings", {
      vw: 844,
      vh: 390,
      remPx: 16,
    }),
  ).toBe(resolvedLandscape);
});

it("uses coarser touch proximity and drag activation slop for finger drags while keeping mouse precision", () => {
  window.localStorage.clear();

  function mockRect(el: HTMLElement, left: number, top: number, width: number, height: number) {
    return vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
  }

  function TouchCoarseDemo() {
    return (
      <>
        <FrameEffect />
        <TopFrameViewport />
        <NotchShell
          name="search"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="coarse-search-shell"
        >
          <button type="button">Search</button>
        </NotchShell>
        <NotchShell
          name="activities"
          isOpen={false}
          onOpen={() => {}}
          onClose={() => {}}
          data-testid="coarse-activities-shell"
        >
          <button type="button">Activities</button>
        </NotchShell>
      </>
    );
  }

  render(
    <TopFrameProvider>
      <TouchCoarseDemo />
    </TopFrameProvider>,
  );

  const searchShell = screen.getByTestId("coarse-search-shell");
  const activitiesShell = screen.getByTestId("coarse-activities-shell");

  // Search starts at [10..88], Activities sits at [470..554]
  mockRect(searchShell, 10, 4, 78, 56);
  mockRect(activitiesShell, 470, 4, 84, 56);

  // Small 7px touch nudge does not activate drag yet (touch slop is 9px vs mouse 6px)
  fireEvent.pointerDown(searchShell, { pointerId: 70, clientX: 49, clientY: 32, button: 0, pointerType: "touch" });
  fireEvent.pointerMove(window, { pointerId: 70, clientX: 56, clientY: 32 });
  expect(searchShell).not.toHaveAttribute("data-repositioning");
  fireEvent.pointerUp(window, { pointerId: 70, clientX: 56, clientY: 32 });

  // At a 42px edge gap (clientX move +340 => search right at 428, 42px left of 470):
  // Mouse stays unlocked (mouse lock radius = 34px), while Touch locks smoothly (touch lock radius = 48px)
  fireEvent.pointerDown(searchShell, { pointerId: 71, clientX: 49, clientY: 32, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 71, clientX: 389, clientY: 32 });
  expect(searchShell).not.toHaveAttribute("data-merge-ready");
  fireEvent.pointerUp(window, { pointerId: 71, clientX: 389, clientY: 32 });

  fireEvent.pointerDown(searchShell, { pointerId: 72, clientX: 49, clientY: 32, button: 0, pointerType: "touch" });
  fireEvent.pointerMove(window, { pointerId: 72, clientX: 389, clientY: 32 });
  expect(searchShell).toHaveAttribute("data-merge-ready", "true");
  expect(activitiesShell).toHaveAttribute("data-merge-target", "true");
  fireEvent.pointerUp(window, { pointerId: 72, clientX: 389, clientY: 32 });
});

it("dismisses an expanded multi-notch container when clicking collapse/scrim outside", async () => {
  window.localStorage.clear();
  saveStoredNotchGroups([["activities", "search"]]);

  function ScrimMultiProbe() {
    const { openMultiNotchContainer, collapseAll, expandedMultiNotchLeader } = useNotchContext();
    return (
      <>
        <button
          type="button"
          className="dyn-notch-scrim"
          data-testid="test-scrim"
          data-notch-scrim={expandedMultiNotchLeader ? "true" : "false"}
          onClick={collapseAll}
          aria-label="Close scrim"
        />
        <TopFrameViewport />
        <button type="button" onClick={() => openMultiNotchContainer("activities")}>
          Open Multi
        </button>
      </>
    );
  }

  render(
    <TopFrameProvider>
      <ScrimMultiProbe />
    </TopFrameProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Open Multi" }));
  expect(screen.getByTestId("multi-notch-container")).toBeInTheDocument();
  expect(screen.getByTestId("test-scrim")).toHaveAttribute("data-notch-scrim", "true");

  fireEvent.click(screen.getByTestId("test-scrim"));
  expect(screen.getByTestId("test-scrim")).toHaveAttribute("data-notch-scrim", "false");
  await waitFor(() => {
    expect(screen.queryByTestId("multi-notch-container")).not.toBeInTheDocument();
  });
});





