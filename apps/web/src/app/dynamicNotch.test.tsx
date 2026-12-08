/** @vitest-environment jsdom */
import { useRef, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  DOCK_NOTCH_REGISTRY,
  DYNAMIC_NOTCH_NAMES,
  NOTCH_CONFIG,
  NOTCH_EVENTS,
  NOTCH_REGISTRY,
  announceNotchTabChange,
  collapseAllNotches,
  leaveNotchGhost,
  openSettingsNotch,
  toggleSettingsNotch,
  useExclusiveNotch,
  useNotchDismiss,
  useNotchGripDrag,
  useSettingsNotchCommands,
  type NotchName,
} from "./dynamicNotch";
import { NotchProvider } from "./NotchContext";
import { useNotchContext, useNotchSlot } from "./notchContextValue";
import { AccountPinViewport, TopFramePanel, TopFrameProvider, TopFrameViewport, useTopFrame } from "./TopFramePanels";
import { NotchPanel } from "@/components/notches/NotchPanel";
import { NotchShell } from "@/components/notches/NotchShell";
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

it("drags collapsed notches to empty or occupied perimeter anchors, swaps slots, persists to localStorage, and resets cleanly", () => {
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
  expect(settingsShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(settingsShell).toHaveAttribute("data-notch-align", "left");
  expect(screen.getByTestId("custom-flag")).toHaveTextContent("false");

  // Drag Search from top-left down to bottom-center (empty slot) — both shell and frame cutout move live!
  fireEvent.pointerDown(searchShell, { pointerId: 10, clientX: 40, clientY: 20, button: 0, pointerType: "mouse" });
  fireEvent.pointerMove(window, { pointerId: 10, clientX: 512, clientY: 680 });
  expect(searchShell).toHaveAttribute("data-repositioning", "true");
  expect(searchShell).toHaveAttribute("data-reposition-edge", "floating");
  expect(searchShell.style.getPropertyValue("--dyn-reposition-x")).toBe("472px");
  expect(searchShell.style.getPropertyValue("--dyn-reposition-y")).toBe("660px");
  expect(searchFrame).toHaveAttribute("data-repositioning", "true");
  expect(searchFrame).toHaveAttribute("data-reposition-edge", "floating");
  expect(searchFrame.style.getPropertyValue("--dyn-reposition-x")).toBe("472px");
  expect(searchFrame.style.getPropertyValue("--dyn-reposition-y")).toBe("660px");
  const dropZones = document.querySelector(".dyn-notch-drop-zones");
  expect(dropZones?.parentElement).toBe(document.body);
  expect(document.querySelector('[data-drop-anchor="bottom-center"]')).toHaveAttribute("data-drop-active", "true");
  fireEvent.pointerUp(window, { pointerId: 10, clientX: 512, clientY: 680 });

  expect(searchShell).not.toHaveAttribute("data-repositioning");
  expect(searchShell).not.toHaveAttribute("data-reposition-edge");
  expect(searchFrame).not.toHaveAttribute("data-repositioning");
  expect(searchFrame).not.toHaveAttribute("data-reposition-edge");
  expect(searchFrame.style.getPropertyValue("--dyn-reposition-x")).toBe("");
  expect(searchShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(searchShell).toHaveAttribute("data-notch-align", "center");
  expect(screen.getByTestId("custom-flag")).toHaveTextContent("true");

  // Drag Settings from bottom-left onto bottom-center (occupied by Search) -> swaps them!
  fireEvent.pointerDown(settingsShell, { pointerId: 11, clientX: 40, clientY: 700, button: 0, pointerType: "touch" });
  fireEvent.pointerMove(window, { pointerId: 11, clientX: 512, clientY: 700 });
  fireEvent.pointerUp(window, { pointerId: 11, clientX: 512, clientY: 700 });

  expect(settingsShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(settingsShell).toHaveAttribute("data-notch-align", "center");
  expect(searchShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(searchShell).toHaveAttribute("data-notch-align", "left");

  // Reset restores defaults and clears localStorage
  fireEvent.click(screen.getByRole("button", { name: "Reset Layout" }));
  expect(searchShell).toHaveAttribute("data-notch-edge", "top");
  expect(searchShell).toHaveAttribute("data-notch-align", "left");
  expect(settingsShell).toHaveAttribute("data-notch-edge", "bottom");
  expect(settingsShell).toHaveAttribute("data-notch-align", "left");
  expect(screen.getByTestId("custom-flag")).toHaveTextContent("false");
});

it("hugs top and bottom frame borders with live concave-fillet attributes while dragging a notch with real geometry", () => {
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

  // Slide down the left frame edge -> stays fused to left edge
  fireEvent.pointerMove(window, { pointerId: 21, clientX: 46, clientY: 320 });
  expect(shell).toHaveAttribute("data-reposition-edge", "left");
  expect(frame).toHaveAttribute("data-reposition-edge", "left");
  expect(shell.style.getPropertyValue("--dyn-reposition-y")).toBe("290px");
  expect(frame.style.getPropertyValue("--dyn-reposition-y")).toBe("290px");

  // Approach the bottom border -> fuses to bottom edge
  fireEvent.pointerMove(window, { pointerId: 21, clientX: 500, clientY: 740 });
  expect(shell).toHaveAttribute("data-reposition-edge", "bottom");
  expect(shell).toHaveAttribute("data-reposition-align", "center");
  expect(frame).toHaveAttribute("data-reposition-edge", "bottom");
  expect(frame).toHaveAttribute("data-reposition-align", "center");
  expect(shell.style.getPropertyValue("--dyn-reposition-y")).toBe(
    frame.style.getPropertyValue("--dyn-reposition-y"),
  );

  fireEvent.pointerUp(window, { pointerId: 21, clientX: 500, clientY: 740 });
  expect(shell).toHaveAttribute("data-notch-edge", "bottom");
  expect(shell).toHaveAttribute("data-notch-align", "center");
});
