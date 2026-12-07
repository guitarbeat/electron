/** @vitest-environment jsdom */
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const fixtures = vi.hoisted(() => ({
  movies: [] as Array<{ id: string; title: string; genre?: string }>,
  addMovie: vi.fn(),
  search: vi.fn(),
  metadata: vi.fn(),
  openMovie: vi.fn(),
}));
vi.mock("@/app/providerContexts", () => ({
  NavbarToastViewport: () => <div />,
  useUser: () => ({ currentUser: "Aaron" }),
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/hooks/useLibraryData", () => ({
  useMovies: () => ({ movies: fixtures.movies, addMovie: fixtures.addMovie, deleteMovie: vi.fn() }),
  useSuggestions: () => ({ addSuggestion: vi.fn() }),
}));
vi.mock("@/services/metadata", () => ({
  searchMovieAutocomplete: fixtures.search,
  getCachedMovieAutocomplete: () => null,
  fetchOmdbMetadataCached: fixtures.metadata,
}));
vi.mock("@/components/movies/shared", () => ({
  MOVIE_AUTOCOMPLETE_DEBOUNCE_MS: 1,
  MOVIE_AUTOCOMPLETE_MIN_QUERY_LENGTH: 2,
}));
vi.mock("@/components/movies/MovieRecommendationComposer", () => ({
  MovieRecommendationComposer: () => null,
}));
vi.mock("@/components/ui", () => ({
  ProfileMenu: () => <div>Profiles</div>,
  Button: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => <button onClick={onClick}>{children}</button>,
  WorkspaceSearchActions: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  WorkspaceAutocompletePanel: ({ children, id }: { children: React.ReactNode; id: string }) => <div id={id} role="listbox">{children}</div>,
  WorkspaceAutocompleteGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  WorkspaceAutocompleteStatus: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  WorkspaceAutocompleteLoading: () => <div>Loading catalog</div>,
  WorkspaceAutocompletePoster: () => null,
  WorkspaceAutocompleteCopy: ({ title, meta }: { title: string; meta: string }) => <span>{title} {meta}</span>,
  WorkspaceAutocompleteOption: ({ children, onSelect, id }: { children: React.ReactNode; onSelect: () => void; id: string }) => <button id={id} role="option" aria-selected="false" onClick={onSelect}>{children}</button>,
}));
vi.mock("@/components/messages", () => ({
  MessageBoard: () => <div data-testid="inline-message-board">Message board content</div>,
}));
import { TopFrameProvider } from "@/app/TopFramePanels";
import LibrarySearch from "./LibrarySearch";

function Dock({ withFilters = false }: { withFilters?: boolean }) {
  const [query, setQuery] = useState("");
  return (
    <TopFrameProvider>
      <output aria-label="Library query">{query}</output>
      <LibrarySearch
        searchQuery={query}
        onSearchQueryChange={setQuery}
        onOpenMovie={fixtures.openMovie}
        renderFilterSlot={withFilters ? (settings) => <div data-testid="settings-slot">{settings}</div> : undefined}
      />
    </TopFrameProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  fixtures.movies = [];
  fixtures.search.mockResolvedValue([]);
  fixtures.metadata.mockResolvedValue({ imdbRating: "8.8" });
  fixtures.addMovie.mockResolvedValue({ id: "new-movie" });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const searchTrigger = () => screen.getByRole("button", { name: "Search movies (/)" });
const addTrigger = () => screen.getByRole("button", { name: "Add a movie or show (Cmd+K)" });

describe("independent command dock controls", () => {
  it("starts compact, focuses Search with /, and resets it with Escape", async () => {
    render(<Dock />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "/" });
    const input = screen.getByRole("searchbox");
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: "Nolan" } });
    expect(screen.getByLabelText("Library query")).toHaveTextContent("Nolan");
    expect(fixtures.search).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(searchTrigger()).toHaveFocus();
    expect(screen.getByLabelText("Library query")).toBeEmptyDOMElement();
  });

  it("switches to Add with Ctrl+K without changing the library query", async () => {
    render(<Dock />);
    fireEvent.click(searchTrigger());
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Nolan" } });
    fireEvent.keyDown(search, { key: "k", ctrlKey: true });
    const add = screen.getByRole("combobox");
    await waitFor(() => expect(add).toHaveFocus());
    expect(screen.queryByRole("button", { name: "Add movie" })).not.toBeInTheDocument();
    fireEvent.change(add, { target: { value: "Arrival" } });
    expect(screen.getByRole("button", { name: "Add movie" })).toBeEnabled();
    expect(search).toHaveValue("Nolan");
    fireEvent.keyDown(add, { key: "Escape" });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(addTrigger()).toHaveFocus();
    expect(search).toHaveValue("Nolan");
  });

  it("immediately adds a catalog result on Enter or click and keeps the Add input ready for more", async () => {
    fixtures.search.mockResolvedValue([{ title: "Arrival", year: "2016", imdbID: "tt2543164", type: "movie" }]);
    render(<Dock />);
    fireEvent.click(addTrigger());
    const input = screen.getByRole("combobox");
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: "Arriv" } });
    await screen.findByRole("option", { name: /Arrival/ });
    await screen.findByText(/IMDb 8.8/);
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(fixtures.addMovie).toHaveBeenCalledWith("Arrival", { imdbID: "tt2543164", type: "movie" }));
    await waitFor(() => expect(input).toHaveValue(""));
    await waitFor(() => expect(input).toHaveFocus());
  });

  it("keeps the draft and exposes the save failure so it can be retried", async () => {
    fixtures.addMovie.mockRejectedValue(new Error("Shared sync is unavailable"));
    render(<Dock />);
    fireEvent.click(addTrigger());
    const input = screen.getByRole("combobox");
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: "Arrival" } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Shared sync is unavailable");
    expect(input).toHaveValue("Arrival");
    expect(screen.getByRole("button", { name: "Add movie" })).toBeEnabled();
  });

  it("renders the Messages button inside the Activities notch and expands the notch inline when clicked", async () => {
    render(<Dock withFilters />);
    const activitiesRegion = screen.getByRole("region", { name: "Activities and messages" });
    const messagesBtn = screen.getByRole("button", { name: "Messages" });
    expect(activitiesRegion).toContainElement(messagesBtn);
    expect(messagesBtn).toHaveAttribute("data-closes-settings");

    fireEvent.click(messagesBtn);
    const dialog = await screen.findByRole("dialog", { name: "Messages" });
    expect(dialog).toHaveAttribute("data-notch-panel", "activities");
    expect(await screen.findByTestId("inline-message-board")).toBeInTheDocument();
    expect(document.querySelector(".y2k-command-dock")).toHaveAttribute("data-panel-origin", "messages");

    fireEvent.click(screen.getByRole("button", { name: "Close messages" }));
    expect(screen.queryByRole("dialog", { name: "Messages" })).not.toBeInTheDocument();
  });

  it("animates dynamic notch elements when a movie is selected in the workspace", async () => {
    render(
      <TopFrameProvider>
        <LibrarySearch
          searchQuery=""
          onSearchQueryChange={vi.fn()}
          onOpenMovie={fixtures.openMovie}
          selectedMovieId="tt0133093"
        />
      </TopFrameProvider>
    );

    const notches = document.querySelectorAll(".dyn-notch");
    expect(notches.length).toBeGreaterThanOrEqual(3);
    window.dispatchEvent(
      new CustomEvent("workspace:movie-selected", {
        detail: { movieId: "tt0816692", title: "Interstellar" },
      })
    );
    await waitFor(() => {
      expect(document.querySelector('.dyn-notch[data-notch="search"]')).toBeInTheDocument();
    });
  });

  it("renders poster badges and dim watched switches inside the settings-menu__switches container", () => {
    render(
      <TopFrameProvider>
        <LibrarySearch
          searchQuery=""
          onSearchQueryChange={vi.fn()}
          onOpenMovie={fixtures.openMovie}
          renderFilterSlot={(settings) => <div data-testid="settings-slot">{settings}</div>}
          viewSlot={<button type="button">Moving wall</button>}
          soundSlot={<button type="button">Menu sounds</button>}
          badgeSlot={<button type="button">Poster badges</button>}
          dimSlot={<button type="button">Dim watched</button>}
        />
      </TopFrameProvider>
    );

    const switchesContainer = screen.getByTestId("settings-slot").querySelector(".settings-menu__switches");
    expect(switchesContainer).toBeInTheDocument();
    expect(switchesContainer).toContainElement(screen.getByRole("button", { name: "Moving wall" }));
    expect(switchesContainer).toContainElement(screen.getByRole("button", { name: "Menu sounds" }));
    expect(switchesContainer).toContainElement(screen.getByRole("button", { name: "Poster badges" }));
    expect(switchesContainer).toContainElement(screen.getByRole("button", { name: "Dim watched" }));
  });

  it("marks top notch triggers for directional expansion and renders quick-pick search chips", () => {
    fixtures.movies = [
      { id: "m1", title: "Blade Runner", genre: "Sci-Fi, Thriller" },
      { id: "m2", title: "Arrival", genre: "Sci-Fi, Drama" },
      { id: "m3", title: "Dune", genre: "Sci-Fi, Adventure" },
    ];
    window.localStorage.setItem("electron_recent_library_searches_v1", JSON.stringify(["Villeneuve"]));

    render(<Dock withFilters />);
    expect(searchTrigger()).toHaveAttribute("data-notch-trigger", "top");
    expect(addTrigger()).toHaveAttribute("data-notch-trigger", "top");
    expect(screen.getByRole("button", { name: "Messages" })).toHaveAttribute("data-notch-trigger", "top");

    fireEvent.click(searchTrigger());
    const recentChip = screen.getByRole("button", { name: /Villeneuve/i });
    const genreChip = screen.getByRole("button", { name: "Sci-Fi" });
    expect(recentChip).toBeInTheDocument();
    expect(genreChip).toBeInTheDocument();

    fireEvent.click(genreChip);
    expect(screen.getByLabelText("Library query")).toHaveTextContent("Sci-Fi");
    expect(genreChip).toHaveAttribute("aria-pressed", "true");

    // Clicking the active quick-pick chip again toggles the filter off
    fireEvent.click(genreChip);
    expect(screen.getByLabelText("Library query")).toBeEmptyDOMElement();
  });

  it("bridges a zero-match Search query into the Add submenu and supports explicit Close buttons", async () => {
    function SearchWithCountDock() {
      const [query, setQuery] = useState("");
      return (
        <TopFrameProvider>
          <output aria-label="Library query">{query}</output>
          <LibrarySearch
            searchQuery={query}
            searchResultCount={query ? 0 : 3}
            libraryCount={3}
            onSearchQueryChange={setQuery}
            onOpenMovie={fixtures.openMovie}
          />
        </TopFrameProvider>
      );
    }

    render(<SearchWithCountDock />);
    fireEvent.click(searchTrigger());
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Past Lives" } });

    const addBridge = screen.getByRole("button", { name: /\+ Add/i });
    expect(addBridge).toHaveTextContent("Past Lives");
    fireEvent.click(addBridge);

    expect(screen.getByLabelText("Library query")).toBeEmptyDOMElement();
    const addInput = screen.getByRole("combobox");
    await waitFor(() => expect(addInput).toHaveFocus());
    expect(addInput).toHaveValue("Past Lives");

    fireEvent.click(screen.getByRole("button", { name: "Close add movie menu" }));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("closes the expanded Search submenu via the interactive Close button", async () => {
    render(<Dock />);
    fireEvent.click(searchTrigger());
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close watchlist search" }));
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(searchTrigger()).toHaveFocus();
  });

  it("groups Compatibility Quiz, Matchmaker, and Spin & Match behind a single Games menu and restores focus on close", async () => {
    const onQuiz = vi.fn();
    const onMatchmaker = vi.fn();
    window.addEventListener("open-quiz-experience", onQuiz);
    window.addEventListener("open-matchmaker-experience", onMatchmaker);

    try {
      render(<Dock withFilters />);
      const activitiesRegion = screen.getByRole("region", { name: "Activities and messages" });
      const gamesBtn = screen.getByRole("button", { name: "Games" });
      expect(activitiesRegion).toContainElement(gamesBtn);
      expect(gamesBtn).toHaveAttribute("aria-expanded", "false");
      expect(gamesBtn).toHaveAttribute("data-notch-trigger", "top");
      expect(gamesBtn).toHaveAttribute("data-closes-settings");
      expect(screen.queryByRole("button", { name: "Movie quiz" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Pick a movie" })).not.toBeInTheDocument();

      fireEvent.click(gamesBtn);
      const gamesDialog = await screen.findByRole("dialog", { name: "Games" });
      expect(gamesDialog).toHaveAttribute("data-notch-panel", "activities");
      expect(gamesBtn).toHaveAttribute("aria-expanded", "true");
      expect(document.querySelector(".y2k-command-dock")).toHaveAttribute("data-panel-origin", "games");

      const quizItem = screen.getByRole("button", { name: /Compatibility Quiz/i });
      const matchmakerItem = screen.getByRole("button", { name: /Matchmaker/i });
      const spinItem = screen.getByRole("button", { name: /Spin & Match/i });
      expect(quizItem).toBeInTheDocument();
      expect(matchmakerItem).toBeInTheDocument();
      expect(spinItem).toBeInTheDocument();

      // Launching Compatibility Quiz dispatches the global event and closes the menu
      fireEvent.click(quizItem);
      expect(onQuiz).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog", { name: "Games" })).not.toBeInTheDocument();

      // Launching Matchmaker dispatches the global event and closes the menu
      fireEvent.click(gamesBtn);
      fireEvent.click(await screen.findByRole("button", { name: /Matchmaker/i }));
      expect(onMatchmaker).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog", { name: "Games" })).not.toBeInTheDocument();

      // Launching Spin & Match opens the inline picker and Back to Games returns
      fireEvent.click(gamesBtn);
      fireEvent.click(await screen.findByRole("button", { name: /Spin & Match/i }));
      expect(await screen.findByRole("dialog", { name: "Movie picker" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Back to Games" }));
      expect(await screen.findByRole("dialog", { name: "Games" })).toBeInTheDocument();

      // Mobile tab switcher moves between Games and Messages inside the notch
      fireEvent.click(screen.getByRole("tab", { name: "Messages" }));
      expect(await screen.findByRole("dialog", { name: "Messages" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("tab", { name: "Games" }));
      expect(await screen.findByRole("dialog", { name: "Games" })).toBeInTheDocument();

      // Escape closes Games and returns focus to the Games button
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog", { name: "Games" })).not.toBeInTheDocument();
      await waitFor(() => expect(gamesBtn).toHaveFocus());
    } finally {
      window.removeEventListener("open-quiz-experience", onQuiz);
      window.removeEventListener("open-matchmaker-experience", onMatchmaker);
    }
  });
});

