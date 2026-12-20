/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ProfilePinPanel } from "./ProfileControls";

const mockSubmit = vi.fn(async (_pin: string) => true);
const mockCancel = vi.fn();

vi.mock("@/app/TopFramePanels", () => ({
  useTopFrame: () => ({ accountTarget: null, setModalOpen: vi.fn() }),
}));
vi.mock("@/app/dynamicNotch", () => ({
  useExclusiveNotch: vi.fn(),
  useNotchContentHeight: vi.fn(),
  useNotchDismiss: vi.fn(),
  useNotchGhost: vi.fn(),
}));
vi.mock("@/app/notchContextValue", () => ({ useNotchSlot: vi.fn() }));
vi.mock("@/hooks/ui/useAudio", () => ({
  useAudio: () => ({
    playKeypad: vi.fn(),
    playError: vi.fn(),
    playClick: vi.fn(),
  }),
}));
vi.mock("@/app/providers/ProfilePinProvider", () => ({
  useProfileSelection: () => ({ userNeedsPin: () => false }),
  usePinPanel: () => ({
    pendingUser: "Aaron",
    pinSettingsUser: null,
    isChoosingProfile: false,
    pinMode: "set",
    isVerifying: false,
    isSavingPin: false,
    handleChooseProfile: vi.fn(),
    cancelChooser: vi.fn(),
    handlePinSubmit: mockSubmit,
    handlePinSettingsCancel: vi.fn(),
    handlePinSettingsSubmit: vi.fn(),
    clearPendingUser: mockCancel,
  }),
}));

afterEach(() => {
  cleanup();
  mockSubmit.mockClear();
  mockCancel.mockClear();
  vi.useRealTimers();
});

describe("PIN dialog autofill and soft keyboard", () => {
  it("renders no text-entry control that could trigger saved passwords or the soft keyboard", () => {
    render(<ProfilePinPanel />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("input")).toBeNull();
    expect(dialog.querySelector("textarea")).toBeNull();
    expect(dialog.querySelector('[type="password"]')).toBeNull();
    expect(dialog.querySelector("[contenteditable]")).toBeNull();
  });

  it("exposes the PIN slots as a labelled group with a live status", () => {
    render(<ProfilePinPanel />);
    expect(screen.getByRole("group", { name: "PIN entry" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 of 4 digits entered");
    fireEvent.click(screen.getByRole("button", { name: /^1( |$)/ }));
    expect(screen.getByRole("status")).toHaveTextContent("1 of 4 digits entered");
  });

  it("accepts on-screen keypad taps and submits the 4-digit PIN", async () => {
    vi.useFakeTimers();
    render(<ProfilePinPanel />);
    for (const label of [/^1( |$)/, /^2( |$)/, /^3( |$)/, /^4( |$)/]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(mockSubmit).toHaveBeenCalledWith("1234");
  });

  it("accepts physical keyboard digits, Backspace and Escape without an input", async () => {
    vi.useFakeTimers();
    render(<ProfilePinPanel />);
    for (const key of ["9", "9", "Backspace", "5", "6", "7", "8"]) {
      fireEvent.keyDown(window, { key });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(mockSubmit).toHaveBeenCalledWith("9567");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(mockCancel).toHaveBeenCalled();
  });

  it("never focuses a text-entry element when it opens", async () => {
    vi.useFakeTimers();
    render(<ProfilePinPanel />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    const active = document.activeElement as HTMLElement | null;
    expect(active?.tagName).not.toBe("INPUT");
    expect(active?.closest("form")).not.toBeNull();
  });
});
