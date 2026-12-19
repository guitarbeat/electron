/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { GuestSignInCard } from "./GuestSignInCard";

const mockSelectProfile = vi.fn();
const mockUserHasPin = vi.fn((user: string) => user === "Aaron");

vi.mock("@/app/providers/ProfilePinProvider", () => ({
  useProfileSelection: () => ({
    currentUser: null,
    activeUsers: [],
    isDisabled: false,
    isSavingPin: false,
    selectionError: null,
    userHasPin: mockUserHasPin,
    userNeedsPin: () => false,
    selectProfile: mockSelectProfile,
    requestLogin: vi.fn(),
    handleLogout: vi.fn(),
    handleLogoutUser: vi.fn(),
    openPinSettings: vi.fn(),
    clearSelectionError: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  mockSelectProfile.mockClear();
  mockUserHasPin.mockClear();
});

describe("GuestSignInCard", () => {
  it("renders Aaron and Electra sign-in buttons and opens the selected profile", () => {
    render(<GuestSignInCard />);

    expect(screen.getByRole("heading", { name: /Who.s watching/i })).toBeInTheDocument();

    const aaronBtn = screen.getByRole("button", { name: "Sign in as Aaron (PIN required)" });
    const electraBtn = screen.getByRole("button", { name: "Sign in as Electra" });

    expect(aaronBtn).toHaveAttribute("data-tv-autofocus", "");
    expect(aaronBtn).toHaveTextContent("Aaron");
    expect(electraBtn).toHaveTextContent("Electra");
    expect(document.querySelector(".guest-signin__kbd")).not.toBeInTheDocument();
    expect(document.querySelector(".guest-signin__meta")).not.toBeInTheDocument();

    fireEvent.click(aaronBtn);
    expect(mockSelectProfile).toHaveBeenCalledWith("Aaron");

    fireEvent.click(electraBtn);
    expect(mockSelectProfile).toHaveBeenCalledWith("Electra");
  });

  it("supports keyboard shortcuts 1 and 2 outside inputs on TV", () => {
    render(<GuestSignInCard isTv />);

    fireEvent.keyDown(window, { key: "1" });
    expect(mockSelectProfile).toHaveBeenCalledWith("Aaron");

    fireEvent.keyDown(window, { key: "2" });
    expect(mockSelectProfile).toHaveBeenCalledWith("Electra");
  });
});
