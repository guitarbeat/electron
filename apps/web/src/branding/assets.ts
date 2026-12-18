import type { User } from "../shared/types.js";

/**
 * Single source of truth for all static icons, photos, avatar sprites,
 * boot graphics, quiz photos, covers, and UI sound asset paths.
 */

export const BRAND_ASSET_VERSION = "nb12";

const withVersion = (path: string, version = BRAND_ASSET_VERSION): string =>
  `${path}?v=${version}`;

// ─── Pixel Notch Icons ───────────────────────────────────────────────────────

export type PixelNotchIconName =
  | "search"
  | "add"
  | "clapper"
  | "message"
  | "sliders";

export const PIXEL_NOTCH_ICONS: Readonly<Record<PixelNotchIconName, string>> = {
  search: withVersion("/icons/pixel-search.png"),
  add: withVersion("/icons/pixel-add.png"),
  clapper: withVersion("/icons/pixel-clapper.png"),
  message: withVersion("/icons/pixel-message.png"),
  sliders: withVersion("/icons/pixel-sliders.png"),
};

// ─── User Photos & Avatar Fallbacks ──────────────────────────────────────────

export const USER_PHOTOS: Record<User, string> = {
  Aaron: withVersion("/avatars/aaron-pixel-avatar.png"),
  Electra: withVersion("/avatars/electra-pixel-avatar.png"),
};

export type AvatarExpression = "idle" | "blink" | "happy";

export const USER_PHOTO_EXPRESSIONS: Readonly<
  Record<User, Readonly<Record<AvatarExpression, string>>>
> = {
  Aaron: {
    idle: USER_PHOTOS.Aaron,
    blink: withVersion("/avatars/aaron-pixel-avatar-blink.png"),
    happy: withVersion("/avatars/aaron-pixel-avatar-happy.png"),
  },
  Electra: {
    idle: USER_PHOTOS.Electra,
    blink: withVersion("/avatars/electra-pixel-avatar-blink.png"),
    happy: withVersion("/avatars/electra-pixel-avatar-happy.png"),
  },
};

/**
 * Main-screen presentation only (Aaron, Dec 18 2026): Electra's navy moon
 * scarf styling lives here and is used only by the account corner avatar
 * and the main filter trigger pip. Every other surface keeps USER_PHOTOS.
 */
export const MAIN_SCREEN_ELECTRA_EXPRESSIONS: Readonly<
  Record<AvatarExpression, string>
> = {
  idle: withVersion("/avatars/electra-main-avatar.png"),
  blink: withVersion("/avatars/electra-main-avatar-blink.png"),
  happy: withVersion("/avatars/electra-main-avatar-happy.png"),
};

/** Ordered local-first avatar fallback chain used when rendering watcher badges. */
export const USER_PHOTO_FALLBACKS: Readonly<Record<User, readonly string[]>> = {
  Aaron: [
    USER_PHOTOS.Aaron,
    withVersion("/avatars/aaron-avatar-eyes.png"),
    withVersion("/boot/aaron.png"),
    withVersion("/aaron-avatar.png"),
  ],
  Electra: [
    USER_PHOTOS.Electra,
    withVersion("/boot/electra.png"),
    withVersion("/electra-avatar.png"),
  ],
};

// ─── Watch Status Duo Artwork Sprites ────────────────────────────────────────

export type WatchArtworkStatus = "queue" | "watching" | "seen";

export interface WatchArtworkAssetMeta {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly aaronViewBox: string;
  readonly electraViewBox: string;
}

export const WATCH_STATUS_ARTWORK: Readonly<
  Record<WatchArtworkStatus, WatchArtworkAssetMeta>
> = {
  queue: {
    src: withVersion("/avatars/queue-artwork-transparent.png"),
    width: 1200,
    height: 569,
    viewBox: "0 0 1200 569",
    aaronViewBox: "1 0 555 569",
    electraViewBox: "665 0 533 569",
  },
  watching: {
    src: withVersion("/avatars/watching-artwork-transparent.png"),
    width: 1200,
    height: 573,
    viewBox: "0 0 1200 573",
    aaronViewBox: "1 0 553 573",
    electraViewBox: "690 0 508 573",
  },
  seen: {
    src: withVersion("/avatars/seen-artwork-transparent.png"),
    width: 1200,
    height: 594,
    viewBox: "0 0 1200 594",
    aaronViewBox: "1 0 567 594",
    electraViewBox: "649 0 549 594",
  },
};

// ─── Boot, Brand, PWA & Feature Cover Assets ─────────────────────────────────

export const BOOT_ASSETS = {
  duo: withVersion("/boot/watching-popcorn.webp"),
  aaron: withVersion("/boot/aaron.png"),
  electra: withVersion("/boot/electra.png"),
  notchIcon: PIXEL_NOTCH_ICONS.clapper,
} as const;

export const BRAND_ICONS = {
  appIcon: "/electron-app-icon.png",
  logoMark: "/electron-logo-mark.png",
  logoSource: "/electron-logo-source.png",
  faviconSvg: "/favicon.svg",
  faviconIco: "/favicon.ico",
  favicon16: "/favicon-16x16.png",
  favicon32: "/favicon-32x32.png",
  appleTouchIcon: "/apple-touch-icon.png",
  openGraph: "/opengraph.jpg",
} as const;

export const FEATURE_COVER_ASSETS = {
  chat: withVersion("/movie-chat-cover.svg"),
  quiz: withVersion("/movie-quiz-cover.svg"),
  spin: withVersion("/movie-spin-cover.svg"),
} as const;

export const PWA_SCREENSHOT_ASSETS = {
  queue: "/pwa-screenshot-queue.svg",
  memories: "/pwa-screenshot-memories.svg",
} as const;

// ─── Quiz Photo Assets ───────────────────────────────────────────────────────

export const QUIZ_PHOTO_COUNT = 12;

export const getQuizPhotoUrl = (index: number): string =>
  withVersion(`/quiz-photos/quiz-img-${index}.png`);

export const QUIZ_PHOTO_ASSETS: readonly string[] = Array.from(
  { length: QUIZ_PHOTO_COUNT },
  (_, idx) => getQuizPhotoUrl(idx + 1),
);

// ─── UI Audio Cue Assets ─────────────────────────────────────────────────────

export const AUDIO_CUE_ASSETS = {
  cursor: "/xmb/cursor.mp3",
  confirm: "/xmb/confirm.mp3",
  cancel: "/xmb/cancel.mp3",
} as const;

// ─── Public External Origin Assets (Stremio Add-on) ──────────────────────────

export const PUBLIC_PRODUCTION_ORIGIN = "https://electron.alw.lol";
export const STREMIO_ADDON_LOGO_URL = `${PUBLIC_PRODUCTION_ORIGIN}${BRAND_ICONS.appIcon}`;

// ─── Core Precache Manifest ──────────────────────────────────────────────────

export const CORE_PRECACHE_ASSETS: readonly string[] = [
  BRAND_ICONS.faviconSvg,
  BRAND_ICONS.faviconIco,
  BRAND_ICONS.favicon16,
  BRAND_ICONS.favicon32,
  BRAND_ICONS.appleTouchIcon,
  BRAND_ICONS.appIcon,
  BRAND_ICONS.logoMark,
  BRAND_ICONS.logoSource,
  BRAND_ICONS.openGraph,
  PIXEL_NOTCH_ICONS.search,
  PIXEL_NOTCH_ICONS.add,
  PIXEL_NOTCH_ICONS.clapper,
  PIXEL_NOTCH_ICONS.message,
  PIXEL_NOTCH_ICONS.sliders,
  USER_PHOTOS.Aaron,
  USER_PHOTO_EXPRESSIONS.Aaron.blink,
  USER_PHOTO_EXPRESSIONS.Aaron.happy,
  USER_PHOTOS.Electra,
  USER_PHOTO_EXPRESSIONS.Electra.blink,
  USER_PHOTO_EXPRESSIONS.Electra.happy,
  MAIN_SCREEN_ELECTRA_EXPRESSIONS.idle,
  MAIN_SCREEN_ELECTRA_EXPRESSIONS.blink,
  MAIN_SCREEN_ELECTRA_EXPRESSIONS.happy,
  WATCH_STATUS_ARTWORK.queue.src,
  WATCH_STATUS_ARTWORK.watching.src,
  WATCH_STATUS_ARTWORK.seen.src,
  BOOT_ASSETS.duo,
  BOOT_ASSETS.aaron,
  BOOT_ASSETS.electra,
  FEATURE_COVER_ASSETS.chat,
  FEATURE_COVER_ASSETS.quiz,
  FEATURE_COVER_ASSETS.spin,
  PWA_SCREENSHOT_ASSETS.queue,
  PWA_SCREENSHOT_ASSETS.memories,
  withVersion("/aaron-avatar.png"),
  withVersion("/electra-avatar.png"),
];
