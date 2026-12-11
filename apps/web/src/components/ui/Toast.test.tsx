/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { Toast } from "./Toast";

vi.mock("@/hooks/ui/useAudio", () => ({
  useAudio: () => ({
    playSuccess: vi.fn(),
    playError: vi.fn(),
    playPop: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Toast", () => {
  it("applies semantic roles and theme-ready classes for each variant", () => {
    const { rerender } = render(<Toast message="Saved" type="success" />);
    const successEl = screen.getByRole("status");
    expect(successEl).toHaveAttribute("data-toast-type", "success");
    expect(successEl).toHaveClass("toast-notification", "toast--success");
    expect(successEl.querySelector(".toast-notification__progress")).not.toBeNull();

    rerender(<Toast message="Network error" type="error" persistent />);
    const errorEl = screen.getByRole("alert");
    expect(errorEl).toHaveAttribute("data-toast-type", "error");
    expect(errorEl).toHaveClass("toast-notification", "toast--error");
    expect(errorEl.querySelector(".toast-notification__progress")).toBeNull();

    rerender(<Toast message="Synced library" type="info" />);
    const infoEl = screen.getByRole("status");
    expect(infoEl).toHaveAttribute("data-toast-type", "info");
    expect(infoEl).toHaveClass("toast-notification", "toast--info");
  });

  it("pauses auto-dismiss while hovered and resumes on mouse leave", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    render(
      <Toast
        message="Added Airplane!"
        type="success"
        duration={2000}
        onDismiss={onDismiss}
      />,
    );

    const toast = screen.getByRole("status");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseEnter(toast);
    expect(toast).toHaveClass("is-paused");

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseLeave(toast);
    expect(toast).not.toHaveClass("is-paused");

    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("runs action handler and dismisses once when action button is clicked", () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    const onDismiss = vi.fn();

    render(
      <Toast
        message='Removed "Flow"'
        type="info"
        actionLabel="Undo"
        onAction={onAction}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveClass("is-exiting");

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
