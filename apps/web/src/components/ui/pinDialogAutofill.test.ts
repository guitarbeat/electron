import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const source = readFileSync(
  new URL("./ProfileControls.tsx", import.meta.url),
  "utf8",
);

describe("PIN dialog autofill / soft keyboard guard", () => {
  it("has no password or text-entry input that could open saved passwords or the soft keyboard", () => {
    assert.doesNotMatch(source, /type=["']password["']/);
    assert.doesNotMatch(source, /<input[\s>]/);
    assert.doesNotMatch(source, /<textarea[\s>]/);
  });

  it("keeps physical-keyboard digit, Backspace and Escape handling on window", () => {
    assert.match(source, /window\.addEventListener\("keydown"/);
    assert.match(source, /event\.key >= "0" && event\.key <= "9"/);
    assert.match(source, /event\.key === "Backspace"/);
    assert.match(source, /event\.key === "Escape"/);
  });
});
