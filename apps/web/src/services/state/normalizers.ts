import { z } from "zod";
import {
  consoleError,
  deepClone,
  isUser,
  isValidUrl,
  parseJsonContent,
  sanitizeInput,
} from "../../utils/core.js";
import {
  CHARACTERS,
  characterDescriptions as defaultDescriptions,
  neitherDescription as defaultNeither,
  quizQuestions as defaultQuestions,
  isLegacyDefaultQuizQuestions,
  type QuizCharacter,
  type QuizQuestion,
} from "../../shared/quizData.js";
import { reconcileMatchmakerStatus } from "../../components/matchmaker/matchmakerGame.js";
import {
  normalizeOptionalDate,
  normalizeOptionalFiniteNumber,
  normalizeOptionalString,
  normalizeOptionalUrl,
  normalizeRecordList,
  normalizeRequiredDate,
  normalizeRequiredString,
} from "./primitives.js";
import type {
  DailySpinRecord,
  MatchmakerGame,
  Message,
  Movie,
  MovieSuggestion,
  PinsState,
  Place,
  PlaceSuggestion,
  QuizData,
  SpinEntry,
  StateScope,
  StateScopeDataMap,
  UserPins,
} from "./types.js";

// Quiz

export const defaultQuizData: QuizData = {
  questions: defaultQuestions,
  characterDescriptions: defaultDescriptions,
  neitherDescription: defaultNeither,
};

export const cloneQuizData = (data: QuizData): QuizData => deepClone(data);

export const normalizeQuizData = (value: unknown): QuizData | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<QuizData> & {
    characterDescriptions?: Partial<Record<QuizCharacter, unknown>>;
    neitherDescription?: unknown;
  };

  if (!Array.isArray(candidate.questions)) {
    return null;
  }

  const shouldUpgradeLegacyDefaults = isLegacyDefaultQuizQuestions(
    candidate.questions,
  );

  const characterDescriptions = CHARACTERS.reduce<
    Record<QuizCharacter, string>
  >(
    (acc: Record<QuizCharacter, string>, character: QuizCharacter) => {
      const nextValue = shouldUpgradeLegacyDefaults
        ? undefined
        : candidate.characterDescriptions?.[character];
      acc[character] =
        typeof nextValue === "string"
          ? nextValue
          : defaultDescriptions[character];
      return acc;
    },
    {} as Record<QuizCharacter, string>,
  );

  return {
    questions:
      candidate.questions.length > 0 && !shouldUpgradeLegacyDefaults
        ? (candidate.questions as QuizQuestion[])
        : defaultQuestions,
    characterDescriptions,
    neitherDescription:
      !shouldUpgradeLegacyDefaults &&
      typeof candidate.neitherDescription === "string"
        ? candidate.neitherDescription
        : defaultNeither,
  };
};

// Messages

export const cloneMessages = (messages: Message[]): Message[] =>
  messages.map((message) => ({
    ...message,
  }));

export const normalizeMessageRecord = (value: unknown): Message | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const message = value as Partial<Message>;
  const id = normalizeRequiredString(message.id);
  const author = normalizeRequiredString(message.author);
  const content = normalizeRequiredString(message.content);
  const createdAt = normalizeRequiredDate(message.createdAt);

  if (!id || !author || !content || !createdAt) {
    return null;
  }

  return {
    id,
    author,
    content,
    createdAt,
  };
};

export const isMessageRecord = (value: unknown): value is Message =>
  normalizeMessageRecord(value) !== null;

export const parseMessagesContent = (
  content: string | undefined,
): Message[] => {
  if (!content) {
    return [];
  }

  const parsed = parseJsonContent(content, "messages");
  return normalizeRecordList(parsed, normalizeMessageRecord);
};

// Movie Suggestions

const isSuggestionStatus = (
  value: unknown,
): value is MovieSuggestion["status"] =>
  value === "pending" || value === "accepted" || value === "rejected";

const isMovieSuggestionType = (
  value: unknown,
): value is NonNullable<MovieSuggestion["type"]> =>
  value === "movie" || value === "series";

export const normalizeSuggestionRecord = (
  value: unknown,
): MovieSuggestion | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const suggestion = value as Partial<MovieSuggestion>;
  const id = normalizeRequiredString(suggestion.id);
  const title = normalizeRequiredString(suggestion.title);
  const suggestedBy = normalizeRequiredString(suggestion.suggestedBy);
  const createdAt = normalizeRequiredDate(suggestion.createdAt);

  if (
    !id ||
    !title ||
    !suggestedBy ||
    !createdAt ||
    !isSuggestionStatus(suggestion.status)
  ) {
    return null;
  }

  return {
    id,
    title,
    suggestedBy,
    imdbID: normalizeOptionalString(suggestion.imdbID),
    type: isMovieSuggestionType(suggestion.type) ? suggestion.type : undefined,
    status: suggestion.status,
    createdAt,
    reason: normalizeOptionalString(suggestion.reason),
    respondedAt: normalizeOptionalDate(suggestion.respondedAt),
    respondedBy: isUser(suggestion.respondedBy)
      ? suggestion.respondedBy
      : undefined,
  };
};

export const normalizeSuggestions = (value: unknown): MovieSuggestion[] =>
  normalizeRecordList(value, normalizeSuggestionRecord);

// Place Suggestions & Places

const isPlaceSuggestionStatus = (
  value: unknown,
): value is PlaceSuggestion["status"] =>
  value === "pending" || value === "accepted" || value === "rejected";

export const normalizePlaceSuggestionRecord = (
  value: unknown,
): PlaceSuggestion | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const suggestion = value as Partial<PlaceSuggestion>;
  const id = normalizeRequiredString(suggestion.id);
  const name = normalizeRequiredString(suggestion.name);
  const suggestedBy = normalizeRequiredString(suggestion.suggestedBy);
  const createdAt = normalizeRequiredDate(suggestion.createdAt);

  if (
    !id ||
    !name ||
    !suggestedBy ||
    !createdAt ||
    !isPlaceSuggestionStatus(suggestion.status)
  ) {
    return null;
  }

  return {
    id,
    name,
    suggestedBy,
    status: suggestion.status,
    createdAt,
    notes: normalizeOptionalString(suggestion.notes),
    category: normalizeOptionalString(suggestion.category),
    rating: normalizeOptionalString(suggestion.rating),
    description: normalizeOptionalString(suggestion.description),
    imageUrl: normalizeOptionalUrl(suggestion.imageUrl),
    respondedAt: normalizeOptionalDate(suggestion.respondedAt),
    respondedBy: isUser(suggestion.respondedBy)
      ? suggestion.respondedBy
      : undefined,
  };
};

export const normalizePlaceSuggestions = (value: unknown): PlaceSuggestion[] =>
  normalizeRecordList(value, normalizePlaceSuggestionRecord);

export const clonePlaces = (places: Place[]): Place[] =>
  places.map((place) => ({
    ...place,
  }));

export const normalizePlaceRecord = (value: unknown): Place | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const place = value as Partial<Place>;
  const id = normalizeRequiredString(place.id);
  const name = normalizeRequiredString(place.name);
  const createdAt = normalizeRequiredDate(place.createdAt);

  if (!id || !name || !createdAt) {
    return null;
  }

  return {
    id,
    name,
    addedBy: isUser(place.addedBy) ? place.addedBy : undefined,
    notes: normalizeOptionalString(place.notes),
    createdAt,
    visitedAt: normalizeOptionalDate(place.visitedAt),
    lat: normalizeOptionalFiniteNumber(place.lat),
    lng: normalizeOptionalFiniteNumber(place.lng),
    category: normalizeOptionalString(place.category),
    rating: normalizeOptionalString(place.rating),
    description: normalizeOptionalString(place.description),
    imageUrl: normalizeOptionalUrl(place.imageUrl),
  };
};

export const normalizePlaces = (value: unknown): Place[] =>
  normalizeRecordList(value, normalizePlaceRecord);

// Matchmaker

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isMatchmakerStatus = (
  value: unknown,
): value is MatchmakerGame["status"] =>
  value === "active" || value === "completed";

export const normalizeMatchmakerGame = (
  value: unknown,
): MatchmakerGame | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const game = value as Partial<MatchmakerGame>;
  const id = normalizeRequiredString(game.id);
  const createdAt = normalizeRequiredDate(game.createdAt);

  if (
    !id ||
    !createdAt ||
    !isUser(game.startedBy) ||
    !isMatchmakerStatus(game.status) ||
    !isStringArray(game.moviePool) ||
    !isStringArray(game.aaronLikes) ||
    !isStringArray(game.electraLikes) ||
    !isStringArray(game.aaronDislikes) ||
    !isStringArray(game.electraDislikes)
  ) {
    return null;
  }

  return reconcileMatchmakerStatus({
    id,
    createdAt,
    startedBy: game.startedBy,
    status: game.status,
    moviePool: [...game.moviePool],
    aaronLikes: [...game.aaronLikes],
    electraLikes: [...game.electraLikes],
    aaronDislikes: [...game.aaronDislikes],
    electraDislikes: [...game.electraDislikes],
    aaronSwipeOrder: isStringArray(game.aaronSwipeOrder)
      ? [...game.aaronSwipeOrder]
      : [],
    electraSwipeOrder: isStringArray(game.electraSwipeOrder)
      ? [...game.electraSwipeOrder]
      : [],
  });
};

export const cloneMatchmakerGame = (
  game: MatchmakerGame | null,
): MatchmakerGame | null =>
  game
    ? {
        ...game,
        moviePool: [...game.moviePool],
        aaronLikes: [...game.aaronLikes],
        electraLikes: [...game.electraLikes],
        aaronDislikes: [...game.aaronDislikes],
        electraDislikes: [...game.electraDislikes],
        aaronSwipeOrder: [...(game.aaronSwipeOrder ?? [])],
        electraSwipeOrder: [...(game.electraSwipeOrder ?? [])],
      }
    : null;

// Pins

const PinRecordSchema = z.record(z.string(), z.string().trim().min(1));

export type PinRecord = z.infer<typeof PinRecordSchema>;

export const normalizePinRecord = (value: unknown): PinRecord => {
  const result = PinRecordSchema.safeParse(value);
  if (!result.success) {
    return {};
  }

  const normalized: PinRecord = {};
  for (const [key, pinValue] of Object.entries(result.data)) {
    normalized[key] = sanitizeInput(pinValue);
  }

  return normalized;
};

export const isPinRecord = (value: unknown): value is PinRecord => {
  const result = PinRecordSchema.safeParse(value);
  return result.success && Object.keys(result.data).length > 0;
};

export const normalizePinsState = (value: unknown): PinsState => {
  const pins = normalizePinRecord(value);
  return {
    Aaron: Boolean(pins?.Aaron),
    Electra: Boolean(pins?.Electra),
  };
};

export const pinsStateFromHashes = (pins: PinRecord): PinsState => ({
  Aaron: Boolean(pins.Aaron),
  Electra: Boolean(pins.Electra),
});

export const normalizeStoredPins = (value: unknown): PinRecord =>
  normalizePinRecord(value) ?? {};

export const clonePinsState = (pins: PinsState): PinsState => ({ ...pins });

export const clonePins = (pins: UserPins): UserPins => ({ ...pins });

export const normalizeUserPins = (value: unknown): UserPins | null => {
  if (value === null || (typeof value !== "object" && !Array.isArray(value))) {
    return null;
  }

  const result: UserPins = {
    Aaron: undefined,
    Electra: undefined,
  };

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record.Aaron === "string") {
      const trimmed = record.Aaron.trim();
      if (trimmed.length > 0) {
        result.Aaron = trimmed;
      }
    }
    if (typeof record.Electra === "string") {
      const trimmed = record.Electra.trim();
      if (trimmed.length > 0) {
        result.Electra = trimmed;
      }
    }
  }

  return result;
};

export const isUserPinsRecord = (value: unknown): value is UserPins =>
  normalizeUserPins(value) !== null;

export const parsePinsContent = (fileContent: string | undefined): UserPins => {
  if (!fileContent) {
    return {};
  }

  try {
    const parsed = JSON.parse(fileContent);
    return normalizeUserPins(parsed) ?? {};
  } catch (parseError) {
    consoleError("Error parsing PIN file:", parseError);
    return {};
  }
};

// Spin History & Daily Spin

const spinHistoryTitleFromEntry = (entry: unknown): string | null => {
  if (typeof entry === "string") {
    const sanitizedTitle = sanitizeInput(entry);
    return sanitizedTitle || null;
  }
  if (!entry || typeof entry !== "object") {
    return null;
  }
  const entryObject = entry as { title?: unknown; movieTitle?: unknown };
  if (typeof entryObject.title === "string") {
    const sanitizedTitle = sanitizeInput(entryObject.title);
    return sanitizedTitle || null;
  }
  if (typeof entryObject.movieTitle === "string") {
    const sanitizedTitle = sanitizeInput(entryObject.movieTitle);
    return sanitizedTitle || null;
  }
  return null;
};

/** Normalize stored JSON: string[], legacy objects, or invalid -> string[] (newest-first order preserved). */
export const normalizeSpinHistoryParsed = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((entry) => spinHistoryTitleFromEntry(entry))
    .filter((title): title is string => Boolean(title));
};

export const normalizeSpinEntry = (value: unknown): SpinEntry | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const entry = value as Partial<SpinEntry>;
  const movieId = normalizeRequiredString(entry.movieId);
  const movieTitle = normalizeRequiredString(entry.movieTitle);
  const createdAt = normalizeRequiredDate(entry.createdAt);

  if (!movieId || !movieTitle || !createdAt || !isUser(entry.spunBy)) {
    return null;
  }

  return {
    movieId,
    movieTitle,
    spunBy: entry.spunBy,
    createdAt,
  };
};

export const appendDailySpinEntry = (
  current: DailySpinRecord | null,
  nextEntry: SpinEntry,
): DailySpinRecord => {
  const nextDate = nextEntry.createdAt.slice(0, 10);
  const spins = current?.date === nextDate ? current.spins : [];

  return {
    date: nextDate,
    spins: [...spins, nextEntry],
  };
};

export const normalizeDailySpinRecord = (
  value: unknown,
): DailySpinRecord | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<DailySpinRecord> & Partial<SpinEntry>;
  const date = normalizeRequiredString(candidate.date);
  if (!date) {
    return null;
  }

  if (Array.isArray(candidate.spins)) {
    const spins = candidate.spins.flatMap((entry) => {
      const normalized = normalizeSpinEntry(entry);
      return normalized ? [normalized] : [];
    });

    return spins.length > 0 ? { date, spins } : null;
  }

  const legacyEntry = normalizeSpinEntry(candidate);
  if (!legacyEntry) {
    return null;
  }

  return {
    date,
    spins: [legacyEntry],
  };
};

// Movies

const normalizePosterUrl = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = sanitizeInput(value);
  if (!normalized || !isValidUrl(normalized)) {
    return undefined;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === "http:") {
      parsed.protocol = "https:";
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
};

export const cloneMovies = (movies: Movie[]): Movie[] =>
  movies.map((movie) => ({
    ...movie,
    watchedBy: [...movie.watchedBy],
    watchingBy: [...(movie.watchingBy ?? [])],
  }));

export const normalizeMovieRecord = (value: unknown): Movie | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const movie = value as Partial<Movie>;
  const id = normalizeRequiredString(movie.id);
  const title = normalizeRequiredString(movie.title);
  const createdAt = normalizeRequiredDate(movie.createdAt);

  if (!id || !title || !isUser(movie.addedBy) || !createdAt) {
    return null;
  }

  const watchedBy = Array.isArray(movie.watchedBy)
    ? [...new Set(movie.watchedBy.filter(isUser))]
    : [];
  const watchingBy = Array.isArray(movie.watchingBy)
    ? [...new Set(movie.watchingBy.filter(isUser))].filter(
        (user) => !watchedBy.includes(user),
      )
    : [];

  return {
    id,
    title,
    addedBy: movie.addedBy,
    watchedBy,
    watchingBy,
    createdAt,
    posterUrl: normalizePosterUrl(movie.posterUrl),
    customPosterUrl: normalizePosterUrl(movie.customPosterUrl),
    year: normalizeOptionalString(movie.year),
    plot: normalizeOptionalString(movie.plot),
    imdbRating: normalizeOptionalString(movie.imdbRating),
    runtime: normalizeOptionalString(movie.runtime),
    genre: normalizeOptionalString(movie.genre),
    director: normalizeOptionalString(movie.director),
    category: normalizeOptionalString(movie.category),
    mediaType:
      movie.mediaType === "series" || movie.mediaType === "youtube"
        ? movie.mediaType
        : (movie as { type?: string; Type?: string }).type?.toLowerCase() ===
              "series" ||
            (movie as { type?: string; Type?: string }).Type?.toLowerCase() ===
              "series" ||
            (typeof movie.category === "string" &&
              (movie.category.toLowerCase().includes("series") ||
                movie.category.toLowerCase().includes("tv") ||
                movie.category.toLowerCase().includes("show") ||
                movie.category.toLowerCase().includes("miniseries") ||
                movie.category.toLowerCase().includes("anime"))) ||
            (typeof movie.runtime === "string" &&
              (movie.runtime.toLowerCase().includes("season") ||
                movie.runtime.toLowerCase().includes("ep") ||
                movie.runtime.toLowerCase().includes("min/ep"))) ||
            (typeof movie.year === "string" &&
              /\d{4}\s*[–-]\s*(\d{4})?/.test(movie.year))
          ? "series"
          : "movie",
  };
};

export const isMovieRecord = (value: unknown): value is Movie =>
  normalizeMovieRecord(value) !== null;

export const normalizeMovies = (value: unknown): Movie[] =>
  normalizeRecordList(value, normalizeMovieRecord);

const METADATA_FIELDS = [
  "posterUrl",
  "year",
  "plot",
  "imdbRating",
  "runtime",
  "genre",
  "director",
] as const satisfies readonly (keyof Movie)[];

export const mergeMissingMovieMetadata = (
  existing: Movie,
  incoming: Partial<Movie>,
): Partial<Movie> | null => {
  const patch: Partial<Movie> = {};

  for (const field of METADATA_FIELDS) {
    const nextValue = incoming[field];
    if (nextValue && !existing[field]) {
      patch[field] = nextValue;
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
};

export const getDefaultScopeData = <TScope extends StateScope>(
  scope: TScope,
): StateScopeDataMap[TScope] => {
  switch (scope) {
    case "movies":
    case "messages":
    case "places":
    case "suggestions":
    case "placeSuggestions":
      return [] as unknown as StateScopeDataMap[TScope];
    case "quiz":
      return cloneQuizData(defaultQuizData) as StateScopeDataMap[TScope];
    case "matchmaker":
      return cloneMatchmakerGame(null) as StateScopeDataMap[TScope];
    case "pins":
      return {
        Aaron: false,
        Electra: false,
      } as StateScopeDataMap[TScope];
    case "spinHistory":
      return [] as unknown as StateScopeDataMap[TScope];
    case "dailySpin":
      return null as unknown as StateScopeDataMap[TScope];
    default:
      return [] as unknown as StateScopeDataMap[TScope];
  }
};
