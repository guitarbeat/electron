/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { Movie } from "@/shared/types";
import { MovieCard } from "./MovieCard";

const sampleMovie: Movie = {
  id: "test-movie-1",
  title: "Inception",
  year: 2010,
  addedBy: "Aaron",
  watchedBy: ["Aaron", "Electra"],
  watchingBy: [],
  createdAt: "2026-01-01",
};

describe("MovieCard split status outlines and dim toggles", () => {
  it("renders dual-half split outline without face badges when both watched", () => {
    const { container } = render(
      <MovieCard
        movie={sampleMovie}
        currentUser="Aaron"
        activeUsers={["Aaron", "Electra"]}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const card = container.querySelector(".movie-item-card");
    expect(card).toHaveAttribute("data-show-badges", "true");
    expect(card).toHaveAttribute("data-dim-watched", "true");
    expect(card).toHaveAttribute("data-aaron-state", "watched");
    expect(card).toHaveAttribute("data-electra-state", "watched");
    expect(container.querySelector(".movie-item-watchers")).not.toBeInTheDocument();
    expect(container.querySelector(".movie-item-split-outline__half--aaron.movie-item-split-outline__half--watched")).toBeInTheDocument();
    expect(container.querySelector(".movie-item-split-outline__half--electra.movie-item-split-outline__half--watched")).toBeInTheDocument();
  });

  it("renders independent watched and watching halves for asymmetric states", () => {
    const mixedMovie: Movie = {
      ...sampleMovie,
      watchedBy: ["Aaron"],
      watchingBy: ["Electra"],
    };
    const { container } = render(
      <MovieCard
        movie={mixedMovie}
        currentUser="Aaron"
        activeUsers={["Aaron", "Electra"]}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(container.querySelector(".movie-item-split-outline__half--aaron.movie-item-split-outline__half--watched")).toBeInTheDocument();
    expect(container.querySelector(".movie-item-split-outline__half--electra.movie-item-split-outline__half--watching")).toBeInTheDocument();
  });

  it("omits split outline and updates attribute when showBadges is false", () => {
    const { container } = render(
      <MovieCard
        movie={sampleMovie}
        currentUser="Aaron"
        activeUsers={["Aaron", "Electra"]}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        showBadges={false}
      />
    );

    const card = container.querySelector(".movie-item-card");
    expect(card).toHaveAttribute("data-show-badges", "false");
    expect(container.querySelector(".movie-item-split-outline")).not.toBeInTheDocument();
  });

  it("sets data-dim-watched to false when dimWatched is false", () => {
    const { container } = render(
      <MovieCard
        movie={sampleMovie}
        currentUser="Aaron"
        activeUsers={["Aaron", "Electra"]}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        dimWatched={false}
      />
    );

    const card = container.querySelector(".movie-item-card");
    expect(card).toHaveAttribute("data-dim-watched", "false");
  });
});
