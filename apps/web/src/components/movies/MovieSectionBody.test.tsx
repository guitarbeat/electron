/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { Movie } from "@/shared/types";

const motionState = vi.hoisted(() => ({
  reduced: false,
}));

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  return {
    ...actual,
    useReducedMotion: () => motionState.reduced,
    motion: {
      ...actual.motion,
      div: ({
        children,
        initial,
        animate,
        transition,
        className,
      }: {
        children?: React.ReactNode;
        initial?: unknown;
        animate?: unknown;
        transition?: { type?: string; delay?: number; duration?: number };
        className?: string;
      }) => (
        <div
          className={className}
          data-motion-initial={initial === false ? "false" : JSON.stringify(initial)}
          data-motion-animate={JSON.stringify(animate)}
          data-motion-spring={transition?.type ?? ""}
          data-motion-delay={String(transition?.delay ?? "")}
        >
          {children}
        </div>
      ),
    },
  };
});

vi.mock("@/app/providerContexts", () => ({
  useViewport: () => ({ isTv: false }),
}));

vi.mock("@/hooks/useTVFocusManagement", () => ({
  useTVFocusManagement: () => ({ registerElement: () => () => undefined }),
}));

vi.mock("@/components/library/LibrarySearch", () => ({
  default: () => <div data-testid="library-search" />,
}));

vi.mock("./MovieWallFilters", () => ({
  MovieWallFilters: () => null,
}));

vi.mock("./MovieInlineBooklet", () => ({
  MovieInlineBooklet: () => <div data-testid="inline-booklet" />,
}));

vi.mock("./MovieEditModal", () => ({
  MovieEditModal: () => null,
}));

vi.mock("./MovieCard", () => ({
  MovieCard: ({ movie }: { movie: Movie }) => (
    <div data-testid={`movie-card-${movie.id}`}>{movie.title}</div>
  ),
}));

vi.mock("./SuggestionCard", () => ({
  SuggestionCard: () => null,
}));

vi.mock("@/components/ui/DriftWall", () => ({
  default: () => <div data-testid="drift-wall" />,
}));

import { MovieSectionBody } from "./MovieSectionBody";

const movies: Movie[] = [
  { id: "m1", title: "Spirited Away", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01" },
  { id: "m2", title: "Akira", addedBy: "Electra", watchedBy: [], createdAt: "2026-01-02" },
  { id: "m3", title: "Paprika", addedBy: "Aaron", watchedBy: ["Aaron"], createdAt: "2026-01-03" },
];

const baseProps = {
  sections: { queue: movies, completed: [], suggestions: [] },
  isLoading: false,
  isSuggestionsLoading: false,
  currentUser: "Aaron" as const,
  activeUsers: ["Aaron" as const, "Electra" as const],
  isMobile: false,
  processingSuggestionId: null,
  successMovieId: null,
  onAcceptSuggestion: vi.fn(),
  onRejectSuggestion: vi.fn(),
  onDeleteRequest: vi.fn(),
  onToggleError: vi.fn(),
  actions: {
    toggleWatched: vi.fn(),
    editMovie: vi.fn(),
    deleteMovie: vi.fn(),
    addMovie: vi.fn(),
  },
};

describe("MovieSectionBody watchlist card entrance animations", () => {
  beforeEach(() => {
    motionState.reduced = false;
    window.localStorage.clear();
  });

  afterEach(cleanup);

  it("wraps watchlist grid cards with staggered Y2K spring entrance props", () => {
    const { container } = render(<MovieSectionBody {...baseProps} />);
    const wrappers = Array.from(
      container.querySelectorAll<HTMLElement>(".movie-library-grid__card-motion"),
    );
    expect(wrappers).toHaveLength(3);
    expect(wrappers[0]).toHaveAttribute("data-motion-spring", "spring");
    expect(wrappers[0]).toHaveAttribute("data-motion-delay", "0");
    expect(wrappers[1]).toHaveAttribute("data-motion-delay", "0.018");
    expect(wrappers[2]).toHaveAttribute("data-motion-delay", "0.036");
    expect(wrappers[0]?.getAttribute("data-motion-initial")).not.toBe("false");
  });

  it("disables entrance offsets when reduced motion is preferred", () => {
    motionState.reduced = true;
    const { container } = render(<MovieSectionBody {...baseProps} />);
    const wrappers = Array.from(
      container.querySelectorAll<HTMLElement>(".movie-library-grid__card-motion"),
    );
    expect(wrappers).toHaveLength(3);
    expect(wrappers[0]).toHaveAttribute("data-motion-initial", "false");
    expect(wrappers[0]).toHaveAttribute("data-motion-spring", "");
  });

  it("hides mobile corner chrome while scrolling down the grid and reveals it on scroll up", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("(max-width: 600px)"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const { container } = render(<MovieSectionBody {...baseProps} isMobile />);
      const grid = container.querySelector<HTMLElement>(".movie-library-grid")!;
      Object.defineProperty(grid, "scrollHeight", { value: 1600, configurable: true });
      Object.defineProperty(grid, "clientHeight", { value: 700, configurable: true });

      grid.scrollTop = 120;
      fireEvent.scroll(grid);
      expect(document.documentElement.getAttribute("data-mobile-chrome-hidden")).toBe("true");

      grid.scrollTop = 90;
      fireEvent.scroll(grid);
      expect(document.documentElement.getAttribute("data-mobile-chrome-hidden")).toBeNull();
    } finally {
      document.documentElement.removeAttribute("data-mobile-chrome-hidden");
      window.matchMedia = originalMatchMedia;
    }
  });

  it("scrolls the poster grid when dragged with a mouse pointer and suppresses the trailing click", () => {
    const { container, getByTestId } = render(<MovieSectionBody {...baseProps} />);
    const grid = container.querySelector<HTMLElement>(".movie-library-grid")!;
    const firstCard = getByTestId("movie-card-m1");
    const onCardClick = vi.fn();
    firstCard.addEventListener("click", onCardClick);

    grid.scrollTop = 100;
    fireEvent.pointerDown(firstCard, { pointerId: 1, button: 0, pointerType: "mouse", clientX: 120, clientY: 300 });
    fireEvent.pointerMove(window, { pointerId: 1, pointerType: "mouse", clientX: 120, clientY: 220 });

    expect(grid.getAttribute("data-dragging")).toBe("true");
    expect(grid.scrollTop).toBe(180);

    fireEvent.pointerUp(window, { pointerId: 1, pointerType: "mouse", clientX: 120, clientY: 220 });
    expect(grid.getAttribute("data-dragging")).toBeNull();

    // Synthetic click right after drag should be suppressed so dragging never opens a booklet
    fireEvent.click(firstCard);
    expect(onCardClick).not.toHaveBeenCalled();

    // A normal click without dragging still fires
    fireEvent.click(firstCard);
    expect(onCardClick).toHaveBeenCalledTimes(1);
  });

  it("enables a wide multi-column mobile pan canvas when 3+ movies are visible and stays compact for <= 2", () => {
    const { container, rerender } = render(<MovieSectionBody {...baseProps} isMobile />);
    const canvas = container.querySelector<HTMLElement>(".movie-library-grid__canvas")!;
    expect(canvas.getAttribute("data-mobile-pan")).toBe("true");
    expect(canvas.style.getPropertyValue("--mobile-grid-cols")).toBe("3");

    rerender(
      <MovieSectionBody
        {...baseProps}
        isMobile
        sections={{ queue: movies.slice(0, 2), completed: [], suggestions: [] }}
      />,
    );
    expect(canvas.getAttribute("data-mobile-pan")).toBe("false");
    expect(canvas.style.getPropertyValue("--mobile-grid-cols")).toBe("2");
  });

  it("pans both horizontally and vertically on drag and gently snaps horizontally to the nearest column", () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    window.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    window.cancelAnimationFrame = vi.fn();

    try {
      const { container, getByTestId } = render(<MovieSectionBody {...baseProps} isMobile />);
      const grid = container.querySelector<HTMLElement>(".movie-library-grid")!;
      const firstItem = container.querySelector<HTMLElement>(".movie-library-grid__item")!;
      const firstCard = getByTestId("movie-card-m1");

      Object.defineProperty(grid, "scrollWidth", { value: 900, configurable: true });
      Object.defineProperty(grid, "clientWidth", { value: 390, configurable: true });
      Object.defineProperty(firstItem, "offsetWidth", { value: 160, configurable: true });

      grid.scrollLeft = 40;
      grid.scrollTop = 100;

      // Drag diagonally left-and-up (moving content right and down)
      fireEvent.pointerDown(firstCard, { pointerId: 2, button: 0, pointerType: "mouse", clientX: 250, clientY: 300 });
      fireEvent.pointerMove(window, { pointerId: 2, pointerType: "mouse", clientX: 160, clientY: 230 });

      expect(grid.scrollLeft).toBe(130);
      expect(grid.scrollTop).toBe(170);

      // Pause briefly before release so momentum does not kick in, triggering immediate gentle snap
      const nowSpy = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 200);
      fireEvent.pointerUp(window, { pointerId: 2, pointerType: "mouse", clientX: 160, clientY: 230 });

      // Advance the gentle snap animation past its 220ms duration; column pitch = 160 + 12 = 172px
      const snapCb = rafCallbacks[rafCallbacks.length - 1];
      expect(snapCb).toBeDefined();
      snapCb(performance.now() + 400);
      expect(grid.scrollLeft).toBe(172);
      nowSpy.mockRestore();
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
    }
  });
});
