/** @vitest-environment jsdom */
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { Movie } from "@/shared/types";
import { TopFrameProvider, TopFrameViewport } from "@/app/TopFramePanels";
import { MovieWallFilters } from "./MovieWallFilters";
import { DEFAULT_MOVIE_WALL_FILTERS, filterMovieWall } from "./movieWallUtils";

const movies: Movie[] = [
  { id: "queue", title: "Queued Film", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01" },
  { id: "watching", title: "Started Film", addedBy: "Aaron", watchedBy: [], watchingBy: ["Electra"], createdAt: "2026-01-02" },
  { id: "seen", title: "Finished Film", addedBy: "Aaron", watchedBy: ["Aaron", "Electra"], createdAt: "2026-01-03" },
];
function Filters() {
  const [filters, setFilters] = useState(DEFAULT_MOVIE_WALL_FILTERS);
  const visible = filterMovieWall(movies, filters);
  return <><MovieWallFilters movies={movies} filters={filters} onChange={setFilters} resultCount={visible.length} /><output aria-label="Visible titles">{visible.map(movie => movie.title).join(", ")}</output></>;
}
afterEach(cleanup);

it("keeps portalled filter interactions inside the expanding frame until closed", () => {
  const { container } = render(<TopFrameProvider><TopFrameViewport /><Filters /></TopFrameProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Filters", exact: true }));
  const dialog = screen.getByRole("dialog", { name: "Filters & Settings" });
  expect(container.querySelector(".top-frame-panels")).toContainElement(dialog);
  // The menu is housed in the bottom-left dynamic notch.
  expect(dialog).toHaveAttribute("data-notch-panel", "settings");
  expect(screen.getByRole("button", { name: "Filters", exact: true })).toHaveAttribute("data-notch-trigger", "bottom");
  expect(screen.getByRole("button", { name: "Filters", exact: true })).toHaveAttribute("aria-controls", "movie-wall-filter-panel");
  fireEvent.pointerDown(dialog);
  expect(dialog).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("keeps watch status inside the Filters menu, with the choice on the Filters button", () => {
  render(<Filters />);
  expect(screen.queryByRole("group", { name: "Watch status filters" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Filters", exact: true }));
  const dialog = screen.getByRole("dialog", { name: "Filters & Settings" });
  expect(dialog).toContainElement(screen.getByRole("group", { name: "Watch status filters" }));
  for (const [label, title] of [["Queue", "Queued Film"], ["Watching", "Started Film"], ["Seen", "Finished Film"]]) {
    const button = screen.getByRole("button", { name: `${label}: 1 titles` });
    expect(dialog).toContainElement(button);
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: `Filters, ${label}` })).toHaveTextContent(label);
    expect(screen.getByRole("button", { name: `Filters, ${label}` })).toHaveTextContent("1");
    expect(screen.getByLabelText("Visible titles")).toHaveTextContent(new RegExp(`^${title}$`));
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Filters", exact: true })).toBeInTheDocument();
    expect(screen.getByLabelText("Visible titles")).toHaveTextContent("Queued Film");
    expect(screen.getByLabelText("Visible titles")).toHaveTextContent("Started Film");
    expect(screen.getByLabelText("Visible titles")).toHaveTextContent("Finished Film");
  }
});

it("groups the compact menu into radio rows, an avatar cycle button and a footer Reset filters", () => {
  render(<Filters />);
  fireEvent.click(screen.getByRole("button", { name: "Filters", exact: true }));
  const aaron = screen.getByRole("radiogroup", { name: "Aaron watch status" });
  expect(aaron).toContainElement(screen.getByRole("radio", { name: "Aaron: any status" }));
  expect(screen.getByRole("radio", { name: "Aaron: any status" })).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("radio", { name: /^Aaron: Queue/ }));
  expect(screen.getByRole("radio", { name: /^Aaron: Queue/ })).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("button", { name: /^Cycle Aaron/ }));
  expect(screen.getByRole("radio", { name: /^Aaron: Watching/ })).toHaveAttribute("aria-checked", "true");
  // Sort is grouped into the "Genres & Sort" tab
  fireEvent.click(screen.getByRole("tab", { name: /Genres & Sort/i }));
  expect(screen.getByRole("radiogroup", { name: "Sort by" })).toBeInTheDocument();
  // Formats with nothing in them are hidden; this list only has films.
  expect(screen.queryByRole("radio", { name: /YouTube/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  // Switch back to Filters tab to verify reset
  fireEvent.click(screen.getByRole("tab", { name: /^Filters/i }));
  expect(screen.getByRole("radio", { name: "Aaron: any status" })).toHaveAttribute("aria-checked", "true");
  expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
});

it("supports tabbed notch navigation between Filters, Genres & Sort, and Preferences", () => {
  render(<Filters />);
  fireEvent.click(screen.getByRole("button", { name: "Filters", exact: true }));
  const tabs = screen.getAllByRole("tab");
  expect(tabs).toHaveLength(3);
  expect(tabs[0]).toHaveTextContent("Filters");
  expect(tabs[1]).toHaveTextContent("Genres & Sort");
  expect(tabs[2]).toHaveTextContent("Preferences");

  // Default tab is Filters
  expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("group", { name: "Watch status filters" })).toBeInTheDocument();

  // Switch to Genres & Sort
  fireEvent.click(tabs[1]);
  expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("radiogroup", { name: "Sort by" })).toBeInTheDocument();

  // Switch to Preferences
  fireEvent.click(tabs[2]);
  expect(tabs[2]).toHaveAttribute("aria-selected", "true");
});

it("moves the spring tab pill and emits dynamic-notch:tab-change on keyboard tab switches", () => {
  const events: Array<{ notch: string; tab: string; direction: number }> = [];
  const onTabChange = (event: Event) => {
    events.push((event as CustomEvent<{ notch: string; tab: string; direction: number }>).detail);
  };
  window.addEventListener("dynamic-notch:tab-change", onTabChange);
  try {
    render(<Filters />);
    fireEvent.click(screen.getByRole("button", { name: "Filters", exact: true }));
    const tablist = screen.getByRole("tablist", { name: "Settings and filter sections" });
    const tabs = screen.getAllByRole("tab");

    expect(tabs[0].querySelector(".settings-menu__tab-pill")).toBeInTheDocument();
    expect(tabs[1].querySelector(".settings-menu__tab-pill")).not.toBeInTheDocument();

    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveFocus();
    expect(tabs[1].querySelector(".settings-menu__tab-pill")).toBeInTheDocument();
    expect(tabs[0].querySelector(".settings-menu__tab-pill")).not.toBeInTheDocument();
    expect(events.at(-1)).toEqual({ notch: "settings", tab: "genres", direction: 1 });

    fireEvent.keyDown(tablist, { key: "End" });
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    expect(tabs[2]).toHaveFocus();
    expect(events.at(-1)).toEqual({ notch: "settings", tab: "settings", direction: 1 });

    fireEvent.keyDown(tablist, { key: "Home" });
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveFocus();
    expect(events.at(-1)).toEqual({ notch: "settings", tab: "filters", direction: -1 });
  } finally {
    window.removeEventListener("dynamic-notch:tab-change", onTabChange);
  }
});

it("filters duo queues in one tap and exposes Tonight's pick actions", () => {
  let pickedRandom = 0;
  let openedPicker = 0;
  const onOpenPicker = () => {
    openedPicker += 1;
  };
  window.addEventListener("open-picker-experience", onOpenPicker);

  const duoMovies: Movie[] = [
    { id: "a1", title: "Aaron Queued", addedBy: "Aaron", watchedBy: [], createdAt: "2026-01-01" },
    { id: "e1", title: "Electra Queued", addedBy: "Electra", watchedBy: [], createdAt: "2026-01-02" },
    { id: "e2", title: "Electra Seen", addedBy: "Electra", watchedBy: ["Aaron", "Electra"], createdAt: "2026-01-03" },
  ];

  function DuoFilters() {
    const [filters, setFilters] = useState(DEFAULT_MOVIE_WALL_FILTERS);
    const visible = filterMovieWall(duoMovies, filters);
    return (
      <>
        <MovieWallFilters
          movies={duoMovies}
          filters={filters}
          onChange={setFilters}
          onPickRandom={() => {
            pickedRandom += 1;
          }}
          resultCount={visible.length}
        />
        <output aria-label="Visible titles">{visible.map((m) => m.title).join(", ")}</output>
      </>
    );
  }

  try {
    render(<DuoFilters />);
    fireEvent.click(screen.getByRole("button", { name: "Filters", exact: true }));
    const aaronQueueBtn = screen.getByRole("button", { name: /Aaron.s queue/i });
    const electraQueueBtn = screen.getByRole("button", { name: /Electra.s queue/i });
    expect(aaronQueueBtn).toHaveTextContent("1");
    expect(electraQueueBtn).toHaveTextContent("1");

    fireEvent.click(electraQueueBtn);
    expect(electraQueueBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Visible titles")).toHaveTextContent(/^Electra Queued$/);

    fireEvent.click(electraQueueBtn);
    expect(electraQueueBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("Visible titles")).toHaveTextContent("Aaron Queued");

    expect(screen.getByText("2 ready in queue")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
    expect(pickedRandom).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Spin wheel" }));
    expect(openedPicker).toBe(1);
  } finally {
    window.removeEventListener("open-picker-experience", onOpenPicker);
  }
});
