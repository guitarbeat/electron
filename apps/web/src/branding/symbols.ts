/**
 * Centralized symbol, genre, badge, and quiz-character visual metadata.
 */

export interface GenreLook {
  emoji: string;
  /** Hue (0–360) the chip is tinted with. */
  hue: number;
}

export const GENRE_SYMBOLS: Readonly<Record<string, GenreLook>> = {
  action: { emoji: "💥", hue: 8 },
  adventure: { emoji: "🧭", hue: 32 },
  animation: { emoji: "🎨", hue: 285 },
  biography: { emoji: "📖", hue: 25 },
  comedy: { emoji: "😂", hue: 48 },
  crime: { emoji: "🕵️", hue: 220 },
  documentary: { emoji: "🎥", hue: 190 },
  drama: { emoji: "🎭", hue: 330 },
  family: { emoji: "🏡", hue: 135 },
  fantasy: { emoji: "🧚", hue: 265 },
  history: { emoji: "📜", hue: 36 },
  horror: { emoji: "👻", hue: 275 },
  music: { emoji: "🎵", hue: 305 },
  musical: { emoji: "🎶", hue: 305 },
  mystery: { emoji: "🔍", hue: 240 },
  romance: { emoji: "💘", hue: 345 },
  "sci-fi": { emoji: "🚀", hue: 200 },
  "science fiction": { emoji: "🚀", hue: 200 },
  sport: { emoji: "⚽", hue: 115 },
  thriller: { emoji: "🔪", hue: 355 },
  war: { emoji: "⚔️", hue: 18 },
  western: { emoji: "🤠", hue: 28 },
};

export const GENRE_DEFAULT_SYMBOL = "🎬";

/** The look for a genre chip; unknown genres get a stable hue from their name. */
export function getGenreLook(genre: string): GenreLook {
  const key = genre.trim().toLowerCase();
  const known = GENRE_SYMBOLS[key];
  if (known) return known;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return { emoji: GENRE_DEFAULT_SYMBOL, hue: hash };
}

export const PLACE_DEFAULT_SYMBOL = "📍";
export const MOVIE_NIGHT_BADGE_SYMBOL = "🎬";
export const FLIPBOOK_REPLAY_SYMBOL = "⟳";

export const QUIZ_CHARACTER_EMOJIS: Record<string, string> = {
  Electra: "💖",
  Aaron: "🦉",
  Madeleine: "👑",
  "Nosferatu/Smeemo": "🦇",
  Neither: "🎞️",
};

export const QUIZ_CHARACTER_COLORS: Record<string, string> = {
  Electra: "#ff7ab8",
  Aaron: "#59c3ff",
  Madeleine: "#f7c95c",
  "Nosferatu/Smeemo": "#b58cff",
  Neither: "#8ed6c5",
};

export const QUIZ_CHARACTER_ARCHETYPES: Record<string, string> = {
  Electra: "The Social Spark",
  Aaron: "The Thoughtful Curator",
  Madeleine: "The Main Event",
  "Nosferatu/Smeemo": "The Fearless Wildcard",
  Neither: "The Perfect Blend",
};

export function getQuizCharacterVisual(character: string) {
  return {
    emoji: QUIZ_CHARACTER_EMOJIS[character] ?? "🎞️",
    color: QUIZ_CHARACTER_COLORS[character] ?? "#888888",
    archetype: QUIZ_CHARACTER_ARCHETYPES[character] ?? "Your movie-night match",
  };
}
