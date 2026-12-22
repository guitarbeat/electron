/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ProfilePinPanel } from "./ProfileControls";
import { useTvSpatialNavigation } from "@/hooks/useTVFocusManagement";

const mockSubmit = vi.fn(async (_pin: string) => true);
const mockCancel = vi.fn();
const mockChooseProfile = vi.fn();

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
    handleChooseProfile: mockChooseProfile,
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
  mockChooseProfile.mockClear();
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

  it("offers one dismiss control and a labelled profile switch", () => {
    render(<ProfilePinPanel />);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    const switchUser = screen.getByRole("button", { name: "Switch to Electra" });
    expect(switchUser).toHaveTextContent(/Switch to\s*Electra/);
    fireEvent.click(switchUser);
    expect(mockChooseProfile).toHaveBeenCalledWith("Electra");
    expect(mockCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(mockCancel).toHaveBeenCalledTimes(1);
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

  it("deletes a PIN digit on Backspace instead of closing the dialog when desktop spatial navigation is mounted", async () => {
    vi.useFakeTimers();
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        media: "",
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
    try {
      const Harness = () => {
        useTvSpatialNavigation(false);
        return <ProfilePinPanel />;
      };
      render(<Harness />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      const dialog = screen.getByRole("dialog");
      const form = dialog.querySelector<HTMLFormElement>("form[data-pin-entry='true']");
      expect(form).not.toBeNull();
      expect(document.activeElement).toBe(form);

      fireEvent.keyDown(form!, { key: "1" });
      fireEvent.keyDown(form!, { key: "2" });
      expect(screen.getByRole("status")).toHaveTextContent("2 of 4 digits entered");

      fireEvent.keyDown(form!, { key: "Backspace" });
      expect(mockCancel).not.toHaveBeenCalled();
      expect(screen.getByRole("status")).toHaveTextContent("1 of 4 digits entered");

      fireEvent.keyDown(form!, { key: "Escape" });
      expect(mockCancel).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    }
  });
});
