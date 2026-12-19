/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  buildWorkspaceGridFocusMap,
  isMostlyOnScreen,
  mapKeyboardEventToTVEventType,
  spatialScore,
  useTVEventHandler,
  useTvSpatialNavigation,
  useWorkspaceGridFocus,
  useTVFocusManagement,
  type Direction,
  type TVEvent,
  type TVFocusState,
  type WorkspaceGridNeighbors,
} from "./useTVFocusManagement";

vi.mock("@/services/xmbAudio", () => ({
  noteXmbUserInput: vi.fn(),
  playXmbCue: vi.fn(),
  playXmbOpen: vi.fn(),
  playXmbSelect: vi.fn(),
  preloadXmbSounds: vi.fn(),
}));

const test = it;


describe("tvSpatialGeometry", () => {
const rect = (x: number, y: number, w = 100, h = 150) => ({ left: x, top: y, right: x + w, bottom: y + h });
test("directional focus rejects candidates behind the current poster", () => {
  for (const [direction, x, y] of [["ArrowRight", -120, 0], ["ArrowLeft", 120, 0], ["ArrowDown", 0, -180], ["ArrowUp", 0, 180]] as const) {
    assert.equal(spatialScore(rect(0, 0), rect(x, y), direction), Infinity);
  }
});
test("poster rows and columns win over closer diagonal controls", () => {
  assert.ok(spatialScore(rect(0, 0), rect(300, 0), "ArrowRight") < spatialScore(rect(0, 0), rect(80, 160), "ArrowRight"));
  assert.ok(spatialScore(rect(0, 0), rect(0, 400), "ArrowDown") < spatialScore(rect(0, 0), rect(110, 160), "ArrowDown"));
});
test("offscreen rows remain eligible so the grid can scroll", () => {
  const direction: Direction = "ArrowDown";
  assert.ok(Number.isFinite(spatialScore(rect(100, 900), rect(100, 1100), direction)));
});

test("moving-wall posters stay reachable when their center is near the screen edge", () => {
  assert.equal(isMostlyOnScreen(rect(100, -20, 160, 240), 960, 540), true);
  assert.equal(isMostlyOnScreen(rect(100, -180, 160, 240), 960, 540), false);
  assert.equal(isMostlyOnScreen(rect(-200, 100, 160, 240), 960, 540), false);
});
});

describe("useTvSpatialNavigation suite", () => {

function makeElementVisible(el: HTMLElement, rect: Partial<DOMRect> = {}) {
  const fullRect: DOMRect = {
    x: rect.left ?? 20,
    y: rect.top ?? 20,
    left: rect.left ?? 20,
    top: rect.top ?? 20,
    right: rect.right ?? (rect.left ?? 20) + (rect.width ?? 120),
    bottom: rect.bottom ?? (rect.top ?? 20) + (rect.height ?? 44),
    width: rect.width ?? 120,
    height: rect.height ?? 44,
    toJSON: () => ({}),
  };
  Object.defineProperty(el, "offsetWidth", { configurable: true, value: fullRect.width });
  Object.defineProperty(el, "offsetHeight", { configurable: true, value: fullRect.height });
  el.getBoundingClientRect = () => fullRect;
  el.getClientRects = () => [fullRect] as unknown as DOMRectList;
  el.scrollIntoView = vi.fn();
}

function TvHarness() {
  useTvSpatialNavigation(true);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [dialogAOpen, setDialogAOpen] = useState(false);
  const [dialogBOpen, setDialogBOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"first" | "second">("first");

  return (
    <div>
      <div className={`y2k-library-search${searchExpanded ? " is-expanded" : ""}`}>
        {!searchExpanded ? (
          <button
            type="button"
            data-notch-trigger="top"
            aria-expanded="false"
            onClick={() => setSearchExpanded(true)}
          >
            Search trigger
          </button>
        ) : (
          <>
            <input type="search" aria-label="Search library" />
            <div className="dyn-notch-quick-picks">
              <button type="button" className="dyn-notch-quick-picks__chip">
                Sci-Fi
              </button>
            </div>
          </>
        )}
      </div>

      <button type="button" onClick={() => setDialogAOpen(true)}>
        Open Dialog A
      </button>

      {dialogAOpen ? (
        <div role="dialog" aria-modal="true" aria-label="Dialog A">
          <div role="tablist" aria-label="Test tabs">
            <button
              type="button"
              role="tab"
              id="test-tab-first"
              aria-selected={activeTab === "first"}
              aria-controls="test-panel-first"
              onClick={() => setActiveTab("first")}
            >
              First Tab
            </button>
            <button
              type="button"
              role="tab"
              id="test-tab-second"
              aria-selected={activeTab === "second"}
              aria-controls="test-panel-second"
              onClick={() => setActiveTab("second")}
            >
              Second Tab
            </button>
          </div>

          {activeTab === "first" ? (
            <div role="tabpanel" id="test-panel-first" aria-labelledby="test-tab-first">
              <button type="button" data-tv-autofocus="" onClick={() => setDialogBOpen(true)}>
                Open Dialog B
              </button>
            </div>
          ) : (
            <div role="tabpanel" id="test-panel-second" aria-labelledby="test-tab-second">
              <button type="button">Second Panel Action</button>
            </div>
          )}

          <button type="button" data-tv-close="" onClick={() => setDialogAOpen(false)}>
            Close A
          </button>
        </div>
      ) : null}

      {dialogBOpen ? (
        <div role="dialog" aria-modal="true" aria-label="Dialog B">
          <button type="button" data-tv-autofocus="">
            Dialog B Action
          </button>
          <button type="button" data-tv-close="" onClick={() => setDialogBOpen(false)}>
            Close B
          </button>
        </div>
      ) : null}
    </div>
  );
}

function hydrateLayout(root: HTMLElement) {
  let y = 20;
  root.querySelectorAll<HTMLElement>("button,input,[role='dialog'],[role='tabpanel'],[role='tablist']").forEach((el) => {
    makeElementVisible(el, { left: 20, top: y, width: 160, height: 44 });
    y += 52;
  });
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.electronTvBack;
});

describe("useTvSpatialNavigation TV ergonomics", () => {
  it("expands a collapsed top notch trigger on ArrowUp and routes Down/Up between Search input and quick-pick chips", () => {
    const { container } = render(<TvHarness />);
    hydrateLayout(container);

    const trigger = screen.getByRole("button", { name: "Search trigger" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowUp" });

    const input = screen.getByRole("searchbox", { name: "Search library" });
    hydrateLayout(container);
    input.focus();
    fireEvent.keyDown(input, { key: "ArrowDown" });

    const chip = screen.getByRole("button", { name: "Sci-Fi" });
    expect(chip).toHaveFocus();

    fireEvent.keyDown(chip, { key: "ArrowUp" });
    expect(input).toHaveFocus();
  });

  it("navigates WAI-ARIA tabs with Left/Right, enters active tabpanel on Down, and adds tactile press feedback on Enter", async () => {
    const { container } = render(<TvHarness />);
    hydrateLayout(container);

    const openA = screen.getByRole("button", { name: "Open Dialog A" });
    openA.focus();
    fireEvent.keyDown(openA, { key: "Enter" });
    expect(openA.dataset.tvPressed).toBe("true");
    fireEvent.click(openA);

    hydrateLayout(container);
    const firstTab = screen.getByRole("tab", { name: "First Tab" });
    const secondTab = screen.getByRole("tab", { name: "Second Tab" });
    firstTab.focus();

    fireEvent.keyDown(firstTab, { key: "ArrowRight" });
    expect(secondTab).toHaveAttribute("aria-selected", "true");
    expect(secondTab).toHaveFocus();

    hydrateLayout(container);
    fireEvent.keyDown(secondTab, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Second Panel Action" })).toHaveFocus();

    await waitFor(() => expect(openA.dataset.tvPressed).toBeUndefined(), { timeout: 500 });
  });

  it("restores focus cleanly through chained modal scopes when Back is pressed", async () => {
    const { container } = render(<TvHarness />);
    hydrateLayout(container);

    const openA = screen.getByRole("button", { name: "Open Dialog A" });
    openA.focus();
    fireEvent.click(openA);
    hydrateLayout(container);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Open Dialog B" })).toHaveFocus();
    });

    const openB = screen.getByRole("button", { name: "Open Dialog B" });
    fireEvent.click(openB);
    hydrateLayout(container);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Dialog B Action" })).toHaveFocus();
    });

    // First Back closes Dialog B and restores focus to Dialog A's opener button
    expect(window.electronTvBack?.()).toBe(true);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Dialog B" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open Dialog B" })).toHaveFocus();
    });

    // Second Back closes Dialog A and restores focus to the page opener button
    expect(window.electronTvBack?.()).toBe(true);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Dialog A" })).not.toBeInTheDocument();
      expect(openA).toHaveFocus();
    });
  });

  it("maps Android TV and Fire OS remote keys including legacy Unidentified keyCodes", () => {
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "Up" }))).toBe("up");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "Down" }))).toBe("down");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "Left" }))).toBe("left");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "Right" }))).toBe("right");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "Select" }))).toBe("select");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "NumpadEnter" }))).toBe("select");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "DPAD_CENTER" }))).toBe("select");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "Back" }))).toBe("back");
    expect(mapKeyboardEventToTVEventType(new KeyboardEvent("keydown", { key: "XF86Back" }))).toBe("back");

    const makeLegacy = (keyCode: number) => {
      const event = new KeyboardEvent("keydown", { key: "Unidentified" });
      Object.defineProperty(event, "keyCode", { value: keyCode });
      return event;
    };
    expect(mapKeyboardEventToTVEventType(makeLegacy(19))).toBe("up");
    expect(mapKeyboardEventToTVEventType(makeLegacy(20))).toBe("down");
    expect(mapKeyboardEventToTVEventType(makeLegacy(21))).toBe("left");
    expect(mapKeyboardEventToTVEventType(makeLegacy(22))).toBe("right");
    expect(mapKeyboardEventToTVEventType(makeLegacy(23))).toBe("select");
    expect(mapKeyboardEventToTVEventType(makeLegacy(4))).toBe("back");
    expect(mapKeyboardEventToTVEventType(makeLegacy(85))).toBe("playPause");
  });

  it("traps guest-signin focus boundary, tracks data-tv-focused, and emits edge-hit feedback", async () => {
    const onAaronClick = vi.fn();
    function BoundaryHarness() {
      useTvSpatialNavigation(true);
      return (
        <div>
          <button type="button">Outside Chrome</button>
          <section data-tv-focus-boundary="guest-signin">
            <button type="button" data-tv-autofocus="" onClick={onAaronClick}>
              Aaron
            </button>
            <button type="button">Electra</button>
          </section>
        </div>
      );
    }

    const { container } = render(<BoundaryHarness />);
    const outside = screen.getByRole("button", { name: "Outside Chrome" });
    const boundary = container.querySelector<HTMLElement>('[data-tv-focus-boundary="guest-signin"]')!;
    const aaron = screen.getByRole("button", { name: "Aaron" });
    const electra = screen.getByRole("button", { name: "Electra" });
    makeElementVisible(outside, { left: 20, top: 20, width: 120, height: 40 });
    makeElementVisible(boundary, { left: 20, top: 120, width: 420, height: 200 });
    makeElementVisible(aaron, { left: 40, top: 160, width: 160, height: 120 });
    makeElementVisible(electra, { left: 240, top: 160, width: 160, height: 120 });

    await waitFor(() => expect(aaron).toHaveFocus());
    expect(aaron).toHaveAttribute("data-tv-focused", "true");

    // Up/Left at Aaron edge stays trapped inside guest-signin and tags edge-hit
    fireEvent.keyDown(aaron, { key: "ArrowUp" });
    expect(aaron).toHaveFocus();
    expect(aaron).toHaveAttribute("data-tv-edge-hit", "up");

    // Legacy Fire OS "Right" alias moves Aaron -> Electra and transfers data-tv-focused
    fireEvent.keyDown(aaron, { key: "Right" });
    expect(electra).toHaveFocus();
    expect(electra).toHaveAttribute("data-tv-focused", "true");
    expect(aaron).not.toHaveAttribute("data-tv-focused");

    // Right at Electra edge stays trapped
    fireEvent.keyDown(electra, { key: "ArrowRight" });
    expect(electra).toHaveFocus();
    expect(electra).toHaveAttribute("data-tv-edge-hit", "right");

    // Back to Aaron with legacy "Left" and activate with "Select"
    fireEvent.keyDown(electra, { key: "Left" });
    expect(aaron).toHaveFocus();
    fireEvent.keyDown(aaron, { key: "Select" });
    expect(onAaronClick).toHaveBeenCalledTimes(1);

    // Pointer interaction clears data-tv-focused
    fireEvent.pointerDown(aaron);
    expect(aaron).not.toHaveAttribute("data-tv-focused");
  });
});
});

describe("useWorkspaceGridFocus suite", () => {

interface HarnessProps {
  initialItems?: string[];
  columns?: number;
  explicitTargets?: Record<string, Partial<WorkspaceGridNeighbors>>;
  trapFocus?: boolean;
}

function GridHarness({
  initialItems = ["m1", "m2", "m3", "m4", "m5"],
  columns = 3,
  explicitTargets,
  trapFocus = true,
}: HarnessProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState(initialItems);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { focusedKey, registerItem } = useWorkspaceGridFocus({
    containerRef,
    itemKeys: items,
    columns,
    enabled: true,
    trapFocus,
    explicitTargets,
  });

  return (
    <div>
      <button type="button">Outside Top Button</button>
      <button type="button" onClick={() => setItems((prev) => prev.filter((id) => id !== "m1"))}>
        Remove First
      </button>
      <button type="button" onClick={() => setDialogOpen((open) => !open)}>
        Toggle Dialog
      </button>

      <output aria-label="Focused item">{focusedKey ?? "none"}</output>

      <div
        ref={containerRef}
        className="movie-library-grid"
        data-tv-focus-boundary="workspace-grid"
      >
        <div className="movie-library-grid__canvas">
          {items.map((id) => (
            <div
              key={id}
              ref={registerItem(id)}
              className="movie-library-grid__item"
              data-grid-item-key={id}
            >
              <button type="button" className="movie-item-details-hit-area">
                Movie {id}
              </button>
            </div>
          ))}
        </div>
      </div>

      {dialogOpen ? (
        <div role="dialog" aria-modal="true" aria-label="Overlay dialog">
          <button type="button">Dialog Action</button>
        </div>
      ) : null}

      <button type="button">Outside Bottom Button</button>
    </div>
  );
}

function TVEventSpy({ onEvent }: { onEvent: (evt: TVEvent) => void }) {
  useTVEventHandler(onEvent);
  return <button type="button">Spy Target</button>;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useTVEventHandler", () => {
  it("maps D-pad, select, back, media, and custom tv-remote-event payloads", () => {
    const received: string[] = [];
    render(<TVEventSpy onEvent={(evt) => received.push(evt.eventType)} />);

    const target = screen.getByRole("button", { name: "Spy Target" });
    target.focus();

    fireEvent.keyDown(target, { key: "ArrowUp" });
    fireEvent.keyDown(target, { key: "ArrowDown" });
    fireEvent.keyDown(target, { key: "ArrowLeft" });
    fireEvent.keyDown(target, { key: "ArrowRight" });
    fireEvent.keyDown(target, { key: "Enter" });
    fireEvent.keyDown(target, { key: "Escape" });
    fireEvent.keyDown(target, { key: "MediaPlayPause" });
    window.dispatchEvent(
      new CustomEvent("tv-remote-event", { detail: { eventType: "right" } }),
    );

    expect(received).toEqual([
      "up",
      "down",
      "left",
      "right",
      "select",
      "back",
      "playPause",
      "right",
    ]);
  });
});

describe("buildWorkspaceGridFocusMap", () => {
  it("builds explicit 4-way target maps including ragged last rows and overrides", () => {
    const map = buildWorkspaceGridFocusMap({
      itemKeys: ["m1", "m2", "m3", "m4", "m5"],
      columns: 3,
      explicitTargets: {
        m1: { left: "m3" },
      },
    });

    expect(map.m1).toEqual({ up: null, down: "m4", left: "m3", right: "m2" });
    expect(map.m2).toEqual({ up: null, down: "m5", left: "m1", right: "m3" });
    // m3 is above a ragged second row (only m4, m5), so Down clamps cleanly to m5.
    expect(map.m3).toEqual({ up: null, down: "m5", left: "m2", right: null });
    expect(map.m4).toEqual({ up: "m1", down: null, left: null, right: "m5" });
    expect(map.m5).toEqual({ up: "m2", down: null, left: "m4", right: null });
  });
});

describe("useWorkspaceGridFocus", () => {
  it("maps up, down, left, right D-pad keys to explicit grid targets and traps focus at all edges", () => {
    render(<GridHarness />);

    const m1 = screen.getByRole("button", { name: "Movie m1" });
    const m2 = screen.getByRole("button", { name: "Movie m2" });
    const m3 = screen.getByRole("button", { name: "Movie m3" });
    const m4 = screen.getByRole("button", { name: "Movie m4" });
    const m5 = screen.getByRole("button", { name: "Movie m5" });

    act(() => {
      m1.focus();
    });
    expect(screen.getByLabelText("Focused item")).toHaveTextContent("m1");

    // Top-left boundaries stay trapped inside the workspace grid
    fireEvent.keyDown(m1, { key: "ArrowUp" });
    expect(m1).toHaveFocus();
    fireEvent.keyDown(m1, { key: "ArrowLeft" });
    expect(m1).toHaveFocus();

    // Right across row 0 -> m2 -> m3, then clamped at right edge
    fireEvent.keyDown(m1, { key: "ArrowRight" });
    expect(m2).toHaveFocus();
    fireEvent.keyDown(m2, { key: "ArrowRight" });
    expect(m3).toHaveFocus();
    fireEvent.keyDown(m3, { key: "ArrowRight" });
    expect(m3).toHaveFocus();

    // Down from m3 lands on m5 (ragged bottom row clamp), further Down stays trapped
    fireEvent.keyDown(m3, { key: "ArrowDown" });
    expect(m5).toHaveFocus();
    fireEvent.keyDown(m5, { key: "ArrowDown" });
    expect(m5).toHaveFocus();

    // Left -> m4, Up -> m1
    fireEvent.keyDown(m5, { key: "ArrowLeft" });
    expect(m4).toHaveFocus();
    fireEvent.keyDown(m4, { key: "ArrowUp" });
    expect(m1).toHaveFocus();
  });

  it("supports explicit neighbor overrides for custom D-pad target routing", () => {
    render(
      <GridHarness
        explicitTargets={{
          m1: { down: "m5" },
          m5: { up: "m1" },
        }}
      />,
    );

    const m1 = screen.getByRole("button", { name: "Movie m1" });
    const m5 = screen.getByRole("button", { name: "Movie m5" });

    m1.focus();
    fireEvent.keyDown(m1, { key: "ArrowDown" });
    expect(m5).toHaveFocus();

    fireEvent.keyDown(m5, { key: "ArrowUp" });
    expect(m1).toHaveFocus();
  });

  it("suspends grid focus capture while an overlay dialog is open", () => {
    render(<GridHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Toggle Dialog" }));
    const dialogAction = screen.getByRole("button", { name: "Dialog Action" });
    dialogAction.focus();

    fireEvent.keyDown(dialogAction, { key: "ArrowDown" });
    expect(dialogAction).toHaveFocus();
  });

  it("recovers focus into the active workspace shell grid when the focused item is removed", () => {
    render(<GridHarness />);

    const m1 = screen.getByRole("button", { name: "Movie m1" });
    m1.focus();
    expect(m1).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Remove First" }));
    expect(screen.getByRole("button", { name: "Movie m2" })).toHaveFocus();
  });
});
});

describe("useTVFocusManagement suite", () => {

interface HarnessProps {
  onRender?: () => void;
  onFocusChange?: (state: Readonly<TVFocusState>) => void;
}

function FocusManagementHarness({ onRender, onFocusChange }: HarnessProps) {
  onRender?.();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState(["a", "b", "c", "d", "e", "f"]);
  const [dialogOpen, setDialogOpen] = useState(false);

  const {
    focusStateRef,
    registerElement,
    focusElement,
    focusByIndex,
    shiftFocus,
  } = useTVFocusManagement({
    containerRef,
    itemKeys: items,
    columns: 3,
    enabled: true,
    trapFocus: true,
    onFocusChange,
  });

  return (
    <div>
      <button type="button" onClick={() => focusElement("e")}>
        Focus E
      </button>
      <button type="button" onClick={() => focusByIndex(2)}>
        Focus Index 2
      </button>
      <button type="button" onClick={() => shiftFocus("down")}>
        Shift Down
      </button>
      <button type="button" onClick={() => setItems((prev) => prev.filter((k) => k !== "b"))}>
        Remove B
      </button>
      <button type="button" onClick={() => setDialogOpen((v) => !v)}>
        Toggle Dialog
      </button>
      <button
        type="button"
        onClick={() => {
          const { activeKey, row, col } = focusStateRef.current;
          document.body.dataset.snapshot = `${activeKey}:${row}:${col}`;
        }}
      >
        Snapshot Ref
      </button>

      <div
        ref={containerRef}
        className="movie-library-grid"
        data-tv-focus-boundary="workspace-grid"
      >
        <div className="movie-library-grid__canvas">
          {items.map((key) => (
            <div
              key={key}
              ref={registerElement(key)}
              className="movie-library-grid__item"
              data-grid-item-key={key}
            >
              <button type="button" className="movie-item-details-hit-area">
                Card {key.toUpperCase()}
              </button>
            </div>
          ))}
        </div>
      </div>

      {dialogOpen ? (
        <div role="dialog" aria-modal="true" aria-label="Test Dialog">
          <button type="button">Modal Action</button>
        </div>
      ) : null}
    </div>
  );
}

beforeEach(() => {
  delete document.body.dataset.snapshot;
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useTVFocusManagement", () => {
  it("maintains ref-based focus state across D-pad moves without causing component re-renders", () => {
    const onRender = vi.fn();
    const history: Array<string | null> = [];

    render(
      <FocusManagementHarness
        onRender={onRender}
        onFocusChange={(state) => history.push(state.activeKey)}
      />,
    );
    expect(onRender).toHaveBeenCalledTimes(1);

    const cardA = screen.getByRole("button", { name: "Card A" });
    const cardB = screen.getByRole("button", { name: "Card B" });
    const cardE = screen.getByRole("button", { name: "Card E" });
    const cardD = screen.getByRole("button", { name: "Card D" });

    cardA.focus();
    fireEvent.keyDown(cardA, { key: "ArrowRight" });
    expect(cardB).toHaveFocus();
    fireEvent.keyDown(cardB, { key: "ArrowDown" });
    expect(cardE).toHaveFocus();
    fireEvent.keyDown(cardE, { key: "ArrowLeft" });
    expect(cardD).toHaveFocus();
    fireEvent.keyDown(cardD, { key: "ArrowUp" });
    expect(cardA).toHaveFocus();

    // Still only 1 render — focus state lives purely in focusStateRef + DOM data-grid-focused
    expect(onRender).toHaveBeenCalledTimes(1);
    expect(history).toEqual(["a", "b", "e", "d", "a"]);
    expect(cardA.closest(".movie-library-grid__item")).toHaveAttribute("data-grid-focused", "true");
    expect(cardD.closest(".movie-library-grid__item")).not.toHaveAttribute("data-grid-focused");
  });

  it("supports programmatic focusElement, focusByIndex, and shiftFocus with accurate ref coordinates", () => {
    render(<FocusManagementHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Focus Index 2" }));
    expect(screen.getByRole("button", { name: "Card C" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Snapshot Ref" }));
    expect(document.body.dataset.snapshot).toBe("c:0:2");

    fireEvent.click(screen.getByRole("button", { name: "Shift Down" }));
    expect(screen.getByRole("button", { name: "Card F" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Snapshot Ref" }));
    expect(document.body.dataset.snapshot).toBe("f:1:2");

    fireEvent.click(screen.getByRole("button", { name: "Focus E" }));
    expect(screen.getByRole("button", { name: "Card E" })).toHaveFocus();
  });

  it("traps focus within the active workspace grid edges and recovers focus when the active item unmounts", () => {
    render(<FocusManagementHarness />);

    const cardA = screen.getByRole("button", { name: "Card A" });
    const cardB = screen.getByRole("button", { name: "Card B" });
    cardA.focus();

    fireEvent.keyDown(cardA, { key: "ArrowUp" });
    expect(cardA).toHaveFocus();
    expect(cardA).toHaveAttribute("data-tv-edge-hit", "up");
    fireEvent.keyDown(cardA, { key: "ArrowLeft" });
    expect(cardA).toHaveFocus();
    expect(cardA).toHaveAttribute("data-tv-edge-hit", "left");

    fireEvent.keyDown(cardA, { key: "ArrowRight" });
    expect(cardB).toHaveFocus();

    // Removing the focused card B recovers focus to the card now occupying index 1 (Card C)
    fireEvent.click(screen.getByRole("button", { name: "Remove B" }));
    expect(screen.getByRole("button", { name: "Card C" })).toHaveFocus();
  });

  it("defers D-pad events when a modal dialog overlay is open above the grid", () => {
    render(<FocusManagementHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Toggle Dialog" }));
    const modalAction = screen.getByRole("button", { name: "Modal Action" });
    modalAction.focus();

    fireEvent.keyDown(modalAction, { key: "ArrowRight" });
    expect(modalAction).toHaveFocus();
  });
});
});
