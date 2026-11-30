/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SoundToggleButton } from "./SoundToggleButton";
import { setXmbSoundsEnabled, XMB_SOUND_STORAGE_KEY } from "@/services/xmbAudio";

describe("SoundToggleButton", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("defaults to off on web and toggles persisted sound preference in localStorage", () => {
    render(<SoundToggleButton />);

    const button = screen.getByRole("button", { name: "Turn UI sounds on" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveTextContent("Sound off");
    expect(window.localStorage.getItem(XMB_SOUND_STORAGE_KEY)).toBeNull();

    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAccessibleName("Turn UI sounds off");
    expect(button).toHaveTextContent("Sound on");
    expect(window.localStorage.getItem(XMB_SOUND_STORAGE_KEY)).toBe("on");

    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveAccessibleName("Turn UI sounds on");
    expect(button).toHaveTextContent("Sound off");
    expect(window.localStorage.getItem(XMB_SOUND_STORAGE_KEY)).toBe("off");
  });

  it("restores saved sound-on preference from localStorage on mount", () => {
    window.localStorage.setItem(XMB_SOUND_STORAGE_KEY, "on");

    render(<SoundToggleButton />);

    const button = screen.getByRole("button", { name: "Turn UI sounds off" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("Sound on");
  });

  it("stays synchronized when sound preference changes from elsewhere in the app", () => {
    render(<SoundToggleButton />);

    const button = screen.getByRole("button", { name: "Turn UI sounds on" });
    expect(button).toHaveAttribute("aria-pressed", "false");

    act(() => {
      setXmbSoundsEnabled(true);
    });

    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("Sound on");

    act(() => {
      setXmbSoundsEnabled(false);
    });

    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveTextContent("Sound off");
  });
});
