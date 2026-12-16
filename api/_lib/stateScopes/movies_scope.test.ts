import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { movieScopeDefinition } from "./movies.js";
import type { Movie } from "../../../apps/web/src/shared/types.js";
import type { MutationContext } from "../state.js";

const context: MutationContext = {
  currentUser: "Aaron",
  now: "2024-01-01T00:00:00Z",
};

describe("movieScopeDefinition - add_movies", () => {
  it("adds batch of new movies successfully", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "add_movies",
      {
        items: [
          { id: "m-2", title: "Inception" },
          { id: "m-3", title: "Interstellar" },
        ],
      },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.length, 3);
      assert.equal(result.data[1].title, "Inception");
      assert.equal(result.data[2].title, "Interstellar");
    }
  });

  it("returns conflict if movie ID already exists", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "add_movies",
      {
        items: [{ id: "m-1", title: "Matrix Reloaded" }],
      },
      context,
    );

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.conflict, "Movie already exists.");
    }
  });

  it("skips movies with duplicate normalized titles in existing list or within batch", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: " The Matrix ",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "add_movies",
      {
        items: [
          { id: "m-2", title: "the matrix" }, // duplicate of existing
          { id: "m-3", title: "Avatar" }, // new
          { id: "m-4", title: " avatar " }, // duplicate within batch
        ],
      },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.length, 2);
      assert.equal(result.data[1].id, "m-3");
      assert.equal(result.data[1].title, "Avatar");
    }
  });
});


describe("movieScopeDefinition - MAX_MOVIE_TITLE_LENGTH boundaries", () => {
  it("allows adding a movie with title length equal to MAX_MOVIE_TITLE_LENGTH (200 chars)", () => {
    const title200 = "A".repeat(200);
    const movies: Movie[] = [];

    const result = movieScopeDefinition.mutate(
      movies,
      "add_movie",
      { id: "m-max", title: title200 },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.length, 1);
      assert.equal(result.data[0].title.length, 200);
    }
  });

  it("rejects adding a movie with title length exceeding MAX_MOVIE_TITLE_LENGTH (201 chars)", () => {
    const title201 = "A".repeat(201);
    const movies: Movie[] = [];

    const result = movieScopeDefinition.mutate(
      movies,
      "add_movie",
      { id: "m-too-long", title: title201 },
      context,
    );

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.conflict, "Invalid movie payload.");
    }
  });

  it("allows editing a movie with title length equal to MAX_MOVIE_TITLE_LENGTH (200 chars)", () => {
    const title200 = "B".repeat(200);
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "edit_movie",
      { movieId: "m-1", title: title200 },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data[0].title.length, 200);
    }
  });

  it("rejects editing a movie with title length exceeding MAX_MOVIE_TITLE_LENGTH (201 chars)", () => {
    const title201 = "B".repeat(201);
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "edit_movie",
      { movieId: "m-1", title: title201 },
      context,
    );

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.conflict, "Invalid movie title.");
    }
  });

  it("cycles a viewer from not watched to watching to watched", () => {
    const movies: Movie[] = [
      {
        id: "m-progress",
        title: "The Bear",
        addedBy: "Aaron",
        watchedBy: [],
        watchingBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const started = movieScopeDefinition.mutate(
      movies,
      "toggle_watched",
      { movieId: "m-progress", targetUser: "Electra" },
      context,
    );
    assert.equal(started.ok, true);
    if (!started.ok) return;
    assert.deepEqual(started.data[0].watchingBy, ["Electra"]);
    assert.deepEqual(started.data[0].watchedBy, []);

    const finished = movieScopeDefinition.mutate(
      started.data,
      "toggle_watched",
      { movieId: "m-progress", targetUser: "Electra" },
      context,
    );
    assert.equal(finished.ok, true);
    if (!finished.ok) return;
    assert.deepEqual(finished.data[0].watchingBy, []);
    assert.deepEqual(finished.data[0].watchedBy, ["Electra"]);
  });

  it("toggles watched status for Both parties in a single action", () => {
    const movies: Movie[] = [
      {
        id: "m-both",
        title: "Before Sunrise",
        addedBy: "Aaron",
        watchedBy: ["Aaron"],
        watchingBy: ["Electra"],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const markedBoth = movieScopeDefinition.mutate(
      movies,
      "toggle_watched",
      { movieId: "m-both", targetUser: "Both" },
      context,
    );
    assert.equal(markedBoth.ok, true);
    if (!markedBoth.ok) return;
    assert.deepEqual(markedBoth.data[0].watchedBy, ["Aaron", "Electra"]);
    assert.deepEqual(markedBoth.data[0].watchingBy, []);

    const clearedBoth = movieScopeDefinition.mutate(
      markedBoth.data,
      "toggle_watched",
      { movieId: "m-both", targetUser: "Both" },
      context,
    );
    assert.equal(clearedBoth.ok, true);
    if (!clearedBoth.ok) return;
    assert.deepEqual(clearedBoth.data[0].watchedBy, []);
    assert.deepEqual(clearedBoth.data[0].watchingBy, []);
  });
});

describe("movieScopeDefinition - update_metadata", () => {
  it("updates metadata for a single movie", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "update_metadata",
      { movieId: "m-1", metadata: { year: "1999", genre: "Sci-Fi" } },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data[0].year, "1999");
      assert.equal(result.data[0].genre, "Sci-Fi");
    }
  });

  it("updates metadata for a batch of movies using items payload", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
      {
        id: "m-2",
        title: "Inception",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "update_metadata",
      {
        items: [
          { movieId: "m-1", metadata: { year: "1999" } },
          { movieId: "m-2", metadata: { year: "2010" } },
        ],
      },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data[0].year, "1999");
      assert.equal(result.data[1].year, "2010");
    }
  });
});

describe("movie cast metadata", () => {
  it("preserves cast through metadata updates and stored-state parsing", () => {
    const movies: Movie[] = [{ id: "cast", title: "Arrival", addedBy: "Aaron", watchedBy: [], createdAt: context.now }];
    const result = movieScopeDefinition.mutate(movies, "update_metadata", {
      movieId: "cast", metadata: { actors: "Amy Adams, Jeremy Renner" },
    }, context);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.data[0].actors, "Amy Adams, Jeremy Renner");
    assert.equal(movieScopeDefinition.parse(JSON.stringify(result.data))[0].actors, "Amy Adams, Jeremy Renner");
  });
});

describe("movieScopeDefinition - update_metadata", () => {
  it("updates metadata for a single movie", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "update_metadata",
      { movieId: "m-1", metadata: { year: "1999", genre: "Sci-Fi" } },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data[0].year, "1999");
      assert.equal(result.data[0].genre, "Sci-Fi");
    }
  });

  it("updates metadata for a batch of movies using items payload", () => {
    const movies: Movie[] = [
      {
        id: "m-1",
        title: "Matrix",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
      {
        id: "m-2",
        title: "Inception",
        addedBy: "Aaron",
        watchedBy: [],
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    const result = movieScopeDefinition.mutate(
      movies,
      "update_metadata",
      {
        items: [
          { movieId: "m-1", metadata: { year: "1999" } },
          { movieId: "m-2", metadata: { year: "2010" } },
        ],
      },
      context,
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data[0].year, "1999");
      assert.equal(result.data[1].year, "2010");
    }
  });
});
