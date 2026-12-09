/** @vitest-environment jsdom */
import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { FrameEffect, ViewportFrame } from "./index";

describe("FrameEffect & ViewportFrame", () => {
  it("renders viewport frame overlay with default attributes", () => {
    const html = renderToStaticMarkup(React.createElement(FrameEffect));
    expect(html).toContain('class="viewport-frame"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('data-testid="viewport-frame"');
  });

  it("renders with custom borderWidth, color, borderRadius, and zIndex overrides", () => {
    const html = renderToStaticMarkup(
      React.createElement(FrameEffect, {
        borderWidth: "10px",
        color: "#ff7da8",
        borderRadius: "24px",
        zIndex: 95,
      }),
    );
    expect(html).toContain("--frame-border-width:10px");
    expect(html).toContain("--frame-color:#ff7da8");
    expect(html).toContain("--frame-border-radius:24px");
    expect(html).toContain("--z-index-frame:95");
  });

  it("renders children wrapped inside content wrapper when children are provided", () => {
    const childText = "Hello from framed content";
    const html = renderToStaticMarkup(
      React.createElement(
        FrameEffect,
        null,
        React.createElement("div", { id: "child-node" }, childText),
      ),
    );
    expect(html).toContain('class="frame-effect-root"');
    expect(html).toContain('class="frame-effect-content"');
    expect(html).toContain('id="child-node"');
    expect(html).toContain(childText);
    expect(html).toContain('class="viewport-frame"');
  });

  it("ViewportFrame alias behaves identically to FrameEffect", () => {
    const htmlAlias = renderToStaticMarkup(React.createElement(ViewportFrame));
    const htmlOriginal = renderToStaticMarkup(React.createElement(FrameEffect));
    expect(htmlAlias).toBe(htmlOriginal);
  });

  it("renders declarative notch cutouts with standardized data-notch attributes", () => {
    const html = renderToStaticMarkup(React.createElement(FrameEffect));
    expect(html).toContain('data-notch-slot="search"');
    expect(html).toContain('data-notch-slot="activities"');
    expect(html).toContain('data-notch-slot="add"');
    expect(html).toContain('data-notch-slot="settings"');
    expect(html).toContain('data-notch-slot="profiles"');
    expect(html).toContain('data-notch-edge="top"');
    expect(html).toContain('data-notch-edge="bottom"');
    expect(html).toContain('data-notch-align="center"');
    expect(html).toContain('data-notch-open="false"');
  });

  it("keeps .viewport-frame::after rounded inner corners active when notches are present", () => {
    const dynamicCss = fs.readFileSync(
      path.resolve(__dirname, "../../app/styles/dynamic-notches.css"),
      "utf8",
    );
    const chromeCss = fs.readFileSync(
      path.resolve(__dirname, "../../app/styles/chrome-and-notches.css"),
      "utf8",
    );
    expect(chromeCss).toMatch(
      /\.viewport-frame::after\s*\{[^}]*border-radius:\s*var\(--frame-border-radius,\s*20px\)\s*!important;/,
    );
    expect(dynamicCss).not.toMatch(
      /\.viewport-frame(?::not\(\.viewport-frame--compact\))?::after\s*\{\s*display:\s*none;/,
    );
  });
});
