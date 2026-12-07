import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isTelevisionRuntime, parseLaunchGame, parseMainTab } from "./appRuntime.ts";

describe("appViewState", () => {
test("redirects the retired memories workspace to movies", () => {
  assert.equal(parseMainTab("memories"), "movies");
});

test("redirects the retired places workspace to movies", () => {
  assert.equal(parseMainTab("places"), "movies");
});

test("keeps deep-linked game tabs anchored on the movies workspace", () => {
  assert.equal(parseMainTab("quiz"), "movies");
  assert.equal(parseMainTab("matchmaker"), "movies");
  assert.equal(parseMainTab("spin-match"), "movies");
  assert.equal(parseMainTab("spin"), "movies");
});

test("parses deep-link game targets for quiz, matchmaker, and spin", () => {
  assert.equal(parseLaunchGame("quiz"), "quiz");
  assert.equal(parseLaunchGame("matchmaker"), "matchmaker");
  assert.equal(parseLaunchGame("spin-match"), "matchmaker");
  assert.equal(parseLaunchGame("spin"), "spin");
  assert.equal(parseLaunchGame("movies"), null);
  assert.equal(parseLaunchGame(""), null);
});
});

describe("televisionRuntime", () => {
const DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";

test("Fire TV shell and television browsers opt into the 10-foot runtime", () => {
  assert.equal(
    isTelevisionRuntime(
      "Mozilla/5.0 (Linux; Android 11; AFTKM) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 ElectronTV/1.0",
    ),
    true,
  );
  assert.equal(isTelevisionRuntime("Mozilla/5.0 (Linux; Android 9; AFTSSS) Silk/120"), true);
  assert.equal(isTelevisionRuntime("Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0)"), true);
  assert.equal(isTelevisionRuntime(DESKTOP, "?tv=1"), true);
});

test("ordinary desktop browsers stay on the pointer layout", () => {
  assert.equal(isTelevisionRuntime(DESKTOP), false);
  assert.equal(isTelevisionRuntime(`${DESKTOP} Stremio`), false);
  assert.equal(isTelevisionRuntime(DESKTOP, "?tv=0"), false);
});
});
