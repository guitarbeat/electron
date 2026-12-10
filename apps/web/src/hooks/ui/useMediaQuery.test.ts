import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PHONE_LANDSCAPE_QUERY,
  isMobileViewportDimensions,
  mediaBreakpoints,
} from "./useMediaQuery";

describe("mediaBreakpoints mobile portrait & landscape parity", () => {
  it("includes phone landscape query in mobile and mobileChrome breakpoints", () => {
    assert.ok(mediaBreakpoints.mobile.includes("(max-width: 640px)"));
    assert.ok(mediaBreakpoints.mobile.includes(PHONE_LANDSCAPE_QUERY));
    assert.ok(mediaBreakpoints.mobileChrome.includes("(max-width: 640px)"));
    assert.ok(mediaBreakpoints.mobileChrome.includes(PHONE_LANDSCAPE_QUERY));
    assert.equal(mediaBreakpoints.mobileChrome, mediaBreakpoints.mobile);
  });

  it("treats phone portrait and phone landscape viewports as mobile", () => {
    // Portrait phones
    assert.equal(isMobileViewportDimensions(375, 667), true);
    assert.equal(isMobileViewportDimensions(390, 844), true);
    assert.equal(isMobileViewportDimensions(430, 932), true);

    // Landscape phones
    assert.equal(isMobileViewportDimensions(667, 375), true);
    assert.equal(isMobileViewportDimensions(812, 375), true);
    assert.equal(isMobileViewportDimensions(844, 390), true);
    assert.equal(isMobileViewportDimensions(932, 430), true);
    assert.equal(isMobileViewportDimensions(956, 440), true);
  });

  it("does not treat tablets, laptops, desktops, or Fire TV as mobile", () => {
    // Fire TV (1x and 2x)
    assert.equal(isMobileViewportDimensions(960, 540), false);
    assert.equal(isMobileViewportDimensions(1920, 1080), false);

    // Tablets
    assert.equal(isMobileViewportDimensions(768, 1024), false);
    assert.equal(isMobileViewportDimensions(1024, 768), false);
    assert.equal(isMobileViewportDimensions(1180, 820), false);

    // Laptops & desktops
    assert.equal(isMobileViewportDimensions(1024, 640), false);
    assert.equal(isMobileViewportDimensions(1280, 720), false);
    assert.equal(isMobileViewportDimensions(1440, 900), false);
  });
});
