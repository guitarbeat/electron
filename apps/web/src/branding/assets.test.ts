import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  AUDIO_CUE_ASSETS,
  BOOT_ASSETS,
  BRAND_ASSET_VERSION,
  BRAND_ICONS,
  CORE_PRECACHE_ASSETS,
  FEATURE_COVER_ASSETS,
  PIXEL_NOTCH_ICONS,
  PWA_SCREENSHOT_ASSETS,
  QUIZ_PHOTO_ASSETS,
  USER_PHOTOS,
  USER_PHOTO_EXPRESSIONS,
  USER_PHOTO_FALLBACKS,
  WATCH_STATUS_ARTWORK,
  getQuizPhotoUrl,
} from "./assets.js";
import {
  GENRE_SYMBOLS,
  PLACE_DEFAULT_SYMBOL,
  QUIZ_CHARACTER_COLORS,
  QUIZ_CHARACTER_EMOJIS,
  getGenreLook,
  getQuizCharacterVisual,
} from "./symbols.js";

const PUBLIC_DIR = path.resolve(import.meta.dirname, "../../public");

const toPublicDiskPath = (assetUrl: string): string => {
  const clean = assetUrl.split("?")[0];
  return path.join(PUBLIC_DIR, clean.replace(/^\/+/, ""));
};

const registeredAssetPaths = (): string[] => [
  ...Object.values(PIXEL_NOTCH_ICONS),
  ...Object.values(USER_PHOTOS),
  ...Object.values(USER_PHOTO_EXPRESSIONS).flatMap((expr) =>
    Object.values(expr),
  ),
  ...Object.values(USER_PHOTO_FALLBACKS).flat(),
  ...Object.values(WATCH_STATUS_ARTWORK).map((item) => item.src),
  ...Object.values(BOOT_ASSETS),
  ...Object.values(BRAND_ICONS),
  ...Object.values(FEATURE_COVER_ASSETS),
  ...Object.values(PWA_SCREENSHOT_ASSETS),
  ...QUIZ_PHOTO_ASSETS,
  ...Object.values(AUDIO_CUE_ASSETS),
  ...CORE_PRECACHE_ASSETS,
];

const hasValidImageSignature = (assetPath: string, bytes: Buffer): boolean => {
  const clean = assetPath.split("?")[0].toLowerCase();
  if (clean.endsWith(".png")) {
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (clean.endsWith(".webp")) {
    return (
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (clean.endsWith(".ico")) {
    return bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0;
  }
  if (clean.endsWith(".svg")) {
    return bytes.subarray(0, 512).toString("utf8").includes("<svg");
  }
  return true;
};

describe("centralized branding assets registry", () => {
  it("resolves every registered local asset to an existing file in apps/web/public", () => {
    for (const assetPath of new Set(registeredAssetPaths())) {
      const diskPath = toPublicDiskPath(assetPath);
      assert.ok(
        existsSync(diskPath),
        `Missing registered asset on disk: ${assetPath} -> ${diskPath}`,
      );
    }
  });

  it("keeps every registered image decodable by signature, not just present", () => {
    for (const assetPath of new Set(registeredAssetPaths())) {
      const bytes = readFileSync(toPublicDiskPath(assetPath));
      assert.ok(
        hasValidImageSignature(assetPath, bytes),
        `Registered image has a corrupt or mismatched file signature: ${assetPath}`,
      );
    }
  });

  it("keeps sw.js SHELL_ASSETS synced with CORE_PRECACHE_ASSETS", () => {
    const swSource = readFileSync(path.join(PUBLIC_DIR, "sw.js"), "utf8");
    for (const assetPath of CORE_PRECACHE_ASSETS) {
      assert.ok(
        swSource.includes(`'${assetPath}'`),
        `Expected sw.js SHELL_ASSETS to include ${assetPath}`,
      );
    }
  });

  it("builds stable quiz photo URLs and symbol lookups", () => {
    assert.equal(
      getQuizPhotoUrl(6),
      `/quiz-photos/quiz-img-6.png?v=${BRAND_ASSET_VERSION}`,
    );
    assert.equal(PLACE_DEFAULT_SYMBOL, "📍");
    assert.deepEqual(getGenreLook("Action"), GENRE_SYMBOLS.action);
    const unknown = getGenreLook("Neo-Noir");
    assert.equal(unknown.emoji, "🎬");
    assert.ok(unknown.hue >= 0 && unknown.hue < 360);

    const visual = getQuizCharacterVisual("Aaron");
    assert.equal(visual.emoji, QUIZ_CHARACTER_EMOJIS.Aaron);
    assert.equal(visual.color, QUIZ_CHARACTER_COLORS.Aaron);
  });
});
