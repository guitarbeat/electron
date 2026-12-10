/** @vitest-environment jsdom */
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { useSwipeToDismiss } from "./useSwipeToDismiss";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function SwipeSheet({
  isOpen = true,
  disabled = false,
  onDismiss,
}: {
  isOpen?: boolean;
  disabled?: boolean;
  onDismiss: () => void;
}) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useSwipeToDismiss({
    ref: sheetRef,
    isOpen,
    disabled,
    onDismiss,
  });

  return (
    <div ref={sheetRef} data-testid="swipe-sheet">
      <header data-testid="swipe-handle" data-swipe-handle="">
        Drag Header
      </header>
      <div data-testid="swipe-body">
        <button type="button">Action</button>
      </div>
    </div>
  );
}

describe("useSwipeToDismiss", () => {
  it("dismisses when dragged downward past the threshold distance and clears inline styles", () => {
    const onDismiss = vi.fn();
    render(<SwipeSheet onDismiss={onDismiss} />);
    const sheet = screen.getByTestId("swipe-sheet");

    fireEvent.pointerDown(sheet, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 160,
      clientY: 100,
    });
    fireEvent.pointerMove(window, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 162,
      clientY: 150,
    });

    expect(sheet.dataset.swipingDismiss).toBe("true");
    expect(sheet.style.transform).toBe("translate3d(0, 50px, 0)");

    fireEvent.pointerMove(window, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 164,
      clientY: 205,
    });
    fireEvent.pointerUp(window, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 164,
      clientY: 205,
    });

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(sheet.style.transform).toBe("");
    expect(sheet.dataset.swipingDismiss).toBeUndefined();
  });

  it("dismisses on a quick downward flick even before crossing the full distance threshold", () => {
    let fakeNow = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => fakeNow);

    const onDismiss = vi.fn();
    render(<SwipeSheet onDismiss={onDismiss} />);
    const sheet = screen.getByTestId("swipe-sheet");

    fireEvent.pointerDown(sheet, {
      pointerId: 2,
      pointerType: "touch",
      clientX: 160,
      clientY: 100,
    });

    fakeNow = 1020;
    fireEvent.pointerMove(window, {
      pointerId: 2,
      pointerType: "touch",
      clientX: 160,
      clientY: 150,
    });

    fakeNow = 1035;
    fireEvent.pointerUp(window, {
      pointerId: 2,
      pointerType: "touch",
      clientX: 160,
      clientY: 150,
    });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("snaps back without dismissing when dragged less than the threshold slowly", () => {
    let fakeNow = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => fakeNow);

    const onDismiss = vi.fn();
    render(<SwipeSheet onDismiss={onDismiss} />);
    const sheet = screen.getByTestId("swipe-sheet");

    fireEvent.pointerDown(sheet, {
      pointerId: 3,
      pointerType: "touch",
      clientX: 160,
      clientY: 100,
    });

    fakeNow = 1300;
    fireEvent.pointerMove(window, {
      pointerId: 3,
      pointerType: "touch",
      clientX: 160,
      clientY: 132,
    });

    fakeNow = 1500;
    fireEvent.pointerUp(window, {
      pointerId: 3,
      pointerType: "touch",
      clientX: 160,
      clientY: 132,
    });

    expect(onDismiss).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe("translate3d(0, 0, 0)");
    expect(sheet.dataset.swipingDismiss).toBeUndefined();
  });

  it("ignores horizontal swipes so sliders and tabs keep working", () => {
    const onDismiss = vi.fn();
    render(<SwipeSheet onDismiss={onDismiss} />);
    const sheet = screen.getByTestId("swipe-sheet");

    fireEvent.pointerDown(sheet, {
      pointerId: 4,
      pointerType: "touch",
      clientX: 100,
      clientY: 120,
    });
    fireEvent.pointerMove(window, {
      pointerId: 4,
      pointerType: "touch",
      clientX: 180,
      clientY: 135,
    });
    fireEvent.pointerUp(window, {
      pointerId: 4,
      pointerType: "touch",
      clientX: 180,
      clientY: 135,
    });

    expect(sheet.dataset.swipingDismiss).toBeUndefined();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("ignores body swipes when content is scrolled down, but still allows swiping from [data-swipe-handle]", () => {
    const onDismiss = vi.fn();
    render(<SwipeSheet onDismiss={onDismiss} />);
    const sheet = screen.getByTestId("swipe-sheet");
    const body = screen.getByTestId("swipe-body");
    const handle = screen.getByTestId("swipe-handle");

    Object.defineProperty(body, "scrollTop", {
      value: 48,
      configurable: true,
    });

    // Body drag when scrolled > 1px is blocked so user scrolls back to top naturally
    fireEvent.pointerDown(body, {
      pointerId: 5,
      pointerType: "touch",
      clientX: 150,
      clientY: 200,
    });
    fireEvent.pointerMove(window, {
      pointerId: 5,
      pointerType: "touch",
      clientX: 150,
      clientY: 320,
    });
    fireEvent.pointerUp(window, {
      pointerId: 5,
      pointerType: "touch",
      clientX: 150,
      clientY: 320,
    });
    expect(onDismiss).not.toHaveBeenCalled();

    // Dragging directly on the header swipe handle still dismisses even when body is scrolled
    fireEvent.pointerDown(handle, {
      pointerId: 6,
      pointerType: "touch",
      clientX: 150,
      clientY: 80,
    });
    fireEvent.pointerMove(window, {
      pointerId: 6,
      pointerType: "touch",
      clientX: 150,
      clientY: 190,
    });
    fireEvent.pointerUp(window, {
      pointerId: 6,
      pointerType: "touch",
      clientX: 150,
      clientY: 190,
    });
    expect(sheet.style.transform).toBe("");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
