import { z } from "zod";
import type { StateScope, StateScopeDataMap } from "./types.js";

export const UserSchema = z.enum(["Aaron", "Electra"]);

export const MovieSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    addedBy: z.enum(["Aaron", "Electra"]).or(z.string().min(1)),
    watchedBy: z.array(z.string()).default([]),
    watchingBy: z.array(z.string()).default([]),
    createdAt: z.string(),
    posterUrl: z.string().optional(),
    year: z.string().optional(),
    plot: z.string().optional(),
    imdbRating: z.string().optional(),
    imdbID: z.string().optional(),
    runtime: z.string().optional(),
    genre: z.string().optional(),
    director: z.string().optional(),
    actors: z.string().optional(),
    category: z.string().optional(),
    mediaType: z.enum(["movie", "series", "youtube"]).optional(),
    votes: z.union([z.number(), z.record(z.any())]).optional(),
    voteCount: z.number().optional(),
  })
  .passthrough();

export const MovieSuggestionSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    suggestedBy: z.string().min(1),
    reason: z.string().optional(),
    notes: z.string().optional(),
    imdbID: z.string().optional(),
    type: z.enum(["movie", "series"]).optional(),
    status: z.enum(["pending", "accepted", "rejected"]),
    createdAt: z.string(),
    respondedAt: z.string().optional(),
    respondedBy: z.enum(["Aaron", "Electra"]).optional(),
  })
  .passthrough();

export const MessageSchema = z
  .object({
    id: z.string().min(1),
    author: z.string().min(1),
    content: z.string(),
    createdAt: z.string(),
  })
  .passthrough();

export const PlaceSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    addedBy: z.enum(["Aaron", "Electra"]).optional(),
    notes: z.string().optional(),
    createdAt: z.string(),
    visitedAt: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
    category: z.string().optional(),
    rating: z.string().optional(),
    description: z.string().optional(),
    imageUrl: z.string().optional(),
  })
  .passthrough();

export const PlaceSuggestionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    suggestedBy: z.string().min(1),
    createdAt: z.string(),
    notes: z.string().optional(),
    category: z.string().optional(),
    rating: z.string().optional(),
    description: z.string().optional(),
    imageUrl: z.string().optional(),
    status: z.enum(["pending", "accepted", "rejected"]),
    respondedAt: z.string().optional(),
    respondedBy: z.enum(["Aaron", "Electra"]).optional(),
  })
  .passthrough();

export const QuizDataSchema = z
  .object({
    questions: z.array(z.any()),
    characterDescriptions: z.record(z.string()),
    neitherDescription: z.string(),
  })
  .passthrough();

export const MatchmakerGameSchema = z
  .object({
    id: z.string(),
    moviePool: z.array(z.string()),
    aaronLikes: z.array(z.string()),
    electraLikes: z.array(z.string()),
    aaronDislikes: z.array(z.string()),
    electraDislikes: z.array(z.string()),
    aaronSwipeOrder: z.array(z.string()).optional(),
    electraSwipeOrder: z.array(z.string()).optional(),
    status: z.enum(["active", "completed"]),
    createdAt: z.string(),
    startedBy: z.enum(["Aaron", "Electra"]),
  })
  .passthrough()
  .nullable();

export const PinsStateSchema = z
  .object({
    Aaron: z.boolean(),
    Electra: z.boolean(),
  })
  .passthrough();

export const SpinHistorySchema = z.array(z.string());

export const DailySpinRecordSchema = z
  .object({
    date: z.string(),
    spins: z.array(
      z
        .object({
          movieId: z.string(),
          movieTitle: z.string(),
          spunBy: z.enum(["Aaron", "Electra"]).or(z.string()),
          createdAt: z.string(),
        })
        .passthrough(),
    ),
  })
  .passthrough()
  .nullable();

export const StateScopeSchemas = {
  movies: z.array(MovieSchema),
  messages: z.array(MessageSchema),
  places: z.array(PlaceSchema),
  suggestions: z.array(MovieSuggestionSchema),
  placeSuggestions: z.array(PlaceSuggestionSchema),
  quiz: QuizDataSchema,
  matchmaker: MatchmakerGameSchema,
  pins: PinsStateSchema,
  spinHistory: SpinHistorySchema,
  dailySpin: DailySpinRecordSchema,
} as const;

export const validateScopeData = <TScope extends StateScope>(
  scope: TScope,
  data: unknown,
): StateScopeDataMap[TScope] | null => {
  if (
    data === undefined ||
    (data === null && scope !== "matchmaker" && scope !== "dailySpin")
  ) {
    return null;
  }
  const schema = StateScopeSchemas[scope];
  if (!schema) {
    return null;
  }
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data as StateScopeDataMap[TScope];
  }
  return null;
};
