/**
 * Hooks compatibility barrel.
 *
 * Hooks are organized by architectural layer:
 * - `./data/` — Scoped sync, collections, movies, suggestions, messages, quiz, and pins
 * - `./ui/` — Media queries, audio, modal behavior, animations, tilt, spotlight, fonts, images
 * - `./app/` — PWA runtime and tab navigation
 * - `./useTVFocusManagement` — Spatial TV D-pad focus engine
 */

// Data & domain hooks
export {
  useSyncedScope,
  useMoviesScope,
  useSuggestionsScope,
  type ScopeMutation,
  type SyncedScopeOptions,
} from "./data/useSyncedScope";
export {
  useCollection,
  type CollectionOptions,
  type CollectionScope,
} from "./data/useCollection";
export { useMessages, selectVisibleMessages } from "./data/useMessages";
export { useQuiz, type QuizData } from "./data/useQuiz";
export { usePins } from "./data/usePins";
export * from "./useLibraryData";

// UI & device interaction hooks
export { mediaBreakpoints, useMediaQuery } from "./ui/useMediaQuery";
export { useAudio } from "./ui/useAudio";
export {
  useModalBehavior,
  isScrollBlockedElement,
  type UseModalBehaviorOptions,
} from "./ui/useModalBehavior";
export { useCardTilt } from "./ui/useCardTilt";
export { useFeatureFonts } from "./ui/useFeatureFonts";
export {
  useResilientImage,
  type ImageStatus,
  type UseResilientImageOptions,
  type UseResilientImageResult,
} from "./ui/useResilientImage";

// App runtime hooks
export { usePwaRuntime, type PwaRuntimeResult } from "./app/usePwaRuntime";
export {
  useAppTabNavigation,
  type UseAppTabNavigationOptions,
  type UseAppTabNavigationResult,
} from "./app/useAppTabNavigation";

// Spatial TV focus management
export * from "./useTVFocusManagement";

// Auth persistence
export {
  usePersistentAuth,
  type PersistentAuthOptions,
  type PersistentAuthResult,
} from "../utils/auth.js";
