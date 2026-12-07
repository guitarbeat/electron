import { deepClone } from "../../utils/core.js";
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
  StateScope,
  StateScopeDataMap,
} from "./types.js";
import { getDefaultScopeData } from "./normalizers.js";

export const mockMovies: Movie[] = [
  {
    id: "mock-1",
    title: "The Matrix",
    imdbID: "tt0133093",
    addedBy: "Aaron",
    watchedBy: ["Aaron"],
    createdAt: "2024-01-15T10:00:00Z",
    posterUrl:
      "https://m.media-amazon.com/images/M/MV5BN2NmN2VhMTQtMDNiOS00NDlhLTliMjgtODE2ZTY0ODQyNDRhXkEyXkFqcGc@._V1_SX300.jpg",
    year: "1999",
    plot: "A computer hacker learns about the true nature of reality and his role in the war against its controllers.",
    imdbRating: "8.7",
    runtime: "136 min",
    genre: "Action, Sci-Fi",
    director: "Lana Wachowski, Lilly Wachowski",
  },
  {
    id: "mock-2",
    title: "Inception",
    imdbID: "tt1375666",
    addedBy: "Electra",
    watchedBy: [],
    createdAt: "2024-01-20T14:30:00Z",
    posterUrl:
      "https://m.media-amazon.com/images/M/MV5BMjAxMzY3NjcxNF5BMl5BanBnXkFtZTcwNTI5OTM0Mw@@._V1_SX300.jpg",
    year: "2010",
    plot: "A thief who steals corporate secrets through dream-sharing technology is given the task of planting an idea into the mind of a CEO.",
    imdbRating: "8.8",
    runtime: "148 min",
    genre: "Action, Adventure, Sci-Fi",
    director: "Christopher Nolan",
  },
  {
    id: "mock-3",
    title: "Spirited Away",
    imdbID: "tt0245429",
    addedBy: "Electra",
    watchedBy: ["Aaron", "Electra"],
    createdAt: "2024-01-10T09:00:00Z",
    posterUrl:
      "https://m.media-amazon.com/images/M/MV5BNTEyNmEwOWUtYzkyOC00ZTQ4LTllZmUtMjk0Y2YwOGUzYjRiXkEyXkFqcGc@._V1_SX300.jpg",
    year: "2001",
    plot: "During her family's move to the suburbs, a sullen 10-year-old girl wanders into a world ruled by gods, witches and spirits.",
    imdbRating: "8.6",
    runtime: "125 min",
    genre: "Animation, Adventure, Family",
    director: "Hayao Miyazaki",
  },
  {
    id: "mock-4",
    title: "Parasite",
    imdbID: "tt6751668",
    addedBy: "Aaron",
    watchedBy: ["Electra"],
    createdAt: "2024-02-01T18:00:00Z",
    posterUrl:
      "https://m.media-amazon.com/images/M/MV5BYjk1Y2U4MjQtY2ZiNS00OWQyLWI3MmYtZWUwNmRjYWRiNWNhXkEyXkFqcGc@._V1_SX300.jpg",
    year: "2019",
    plot: "Greed and class discrimination threaten the newly formed symbiotic relationship between the wealthy Park family and the destitute Kim clan.",
    imdbRating: "8.5",
    runtime: "132 min",
    genre: "Drama, Thriller",
    director: "Bong Joon Ho",
  },
  {
    id: "mock-5",
    title: "Everything Everywhere All at Once",
    imdbID: "tt6710474",
    addedBy: "Electra",
    watchedBy: [],
    createdAt: "2024-02-05T12:00:00Z",
    posterUrl:
      "https://m.media-amazon.com/images/M/MV5BOWY3OTg3Y2UtYjE1NC00ZjllLWFiNTQtOGQ1NzZiMzZiMDc0XkEyXkFqcGc@._V1_SX300.jpg",
    year: "2022",
    plot: "A middle-aged Chinese immigrant is swept up into an insane adventure where she alone can save existence by exploring other universes.",
    imdbRating: "7.8",
    runtime: "139 min",
    genre: "Action, Adventure, Comedy",
    director: "Daniel Kwan, Daniel Scheinert",
  },
];

export const mockSuggestions: MovieSuggestion[] = [
  {
    id: "sugg-1",
    title: "Dune: Part Two",
    imdbID: "tt15239678",
    suggestedBy: "Guest",
    reason: "The cinematography is incredible!",
    status: "pending",
    createdAt: "2024-02-10T08:00:00Z",
  },
  {
    id: "sugg-2",
    title: "Poor Things",
    imdbID: "tt14230458",
    suggestedBy: "Friend",
    reason: "Emma Stone is amazing in this",
    status: "pending",
    createdAt: "2024-02-08T16:00:00Z",
  },
];

export const mockMessages: Message[] = [
  {
    id: "msg-1",
    author: "Aaron",
    content: "What should we watch tonight?",
    createdAt: "2024-02-10T19:00:00Z",
  },
  {
    id: "msg-2",
    author: "Electra",
    content: "I'm in the mood for something light and fun!",
    createdAt: "2024-02-10T19:05:00Z",
  },
  {
    id: "msg-3",
    author: "Aaron",
    content: "How about Everything Everywhere? We haven't watched it yet.",
    createdAt: "2024-02-10T19:08:00Z",
  },
];

export const mockPlaces: Place[] = [
  {
    id: "place-1",
    name: "Favorite Coffee Shop",
    addedBy: "Aaron",
    notes: "Best lattes in town, great for reading",
    createdAt: "2024-01-05T10:00:00Z",
    category: "Cafe",
    rating: "4.8",
    lat: 40.7128,
    lng: -74.006,
    imageUrl:
      "https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=600&q=80",
  },
  {
    id: "place-2",
    name: "Sunset Park",
    addedBy: "Electra",
    notes: "Perfect for evening walks and picnics",
    createdAt: "2024-01-12T15:00:00Z",
    visitedAt: "2024-02-01T17:30:00Z",
    category: "Park",
    rating: "4.5",
    lat: 40.6501,
    lng: -74.0027,
    imageUrl:
      "https://images.unsplash.com/photo-1519331379826-f10be5486c6f?w=600&q=80",
  },
  {
    id: "place-3",
    name: "The Cozy Bookstore",
    addedBy: "Electra",
    notes: "Amazing selection of sci-fi and fantasy books",
    createdAt: "2024-01-20T11:00:00Z",
    category: "Bookstore",
    rating: "4.9",
    lat: 40.7484,
    lng: -73.9857,
    imageUrl:
      "https://images.unsplash.com/photo-1507842229452-96a92881a293?w=600&q=80",
  },
  {
    id: "place-4",
    name: "Skyline Rooftop Lounge",
    addedBy: "Aaron",
    notes: "Cocktails with an incredible downtown skyline view",
    createdAt: "2024-01-25T19:00:00Z",
    category: "Bar",
    rating: "4.7",
    lat: 40.7589,
    lng: -73.9851,
    imageUrl:
      "https://images.unsplash.com/photo-1517457373958-b7bdd4587205?w=600&q=80",
  },
  {
    id: "place-5",
    name: "Artisan Bakery & Cafe",
    addedBy: "Electra",
    notes: "Warm croissants and fresh sourdough on Sunday mornings",
    createdAt: "2024-02-02T09:30:00Z",
    category: "Bakery",
    rating: "4.9",
    lat: 40.7306,
    lng: -73.9352,
    imageUrl:
      "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80",
  },
];

export const mockPlaceSuggestions: PlaceSuggestion[] = [
  {
    id: "place-sugg-1",
    name: "New Ramen Place",
    suggestedBy: "Aaron",
    notes: "Heard they have amazing tonkotsu ramen",
    category: "Restaurant",
    status: "pending",
    createdAt: "2024-02-08T12:00:00Z",
  },
];

export const mockQuizData: QuizData = {
  questions: [],
  characterDescriptions: {
    Electra: "Electra",
    Aaron: "Aaron",
    Madeleine: "Madeleine",
    "Nosferatu/Smeemo": "Nosferatu/Smeemo",
  },
  neitherDescription: "Neither",
};

export const mockMatchmakerGame: MatchmakerGame | null = null;

export const mockPins: PinsState = {
  Aaron: true,
  Electra: true,
};

export const mockSpinHistory: string[] = ["mock-1", "mock-3"];

export const mockDailySpin: DailySpinRecord | null = null;

/**
 * Check if we're in mock mode (opt-in local demo mode).
 */
export const isMockMode = (): boolean => {
  if (typeof window === "undefined") {
    return false;
  }
  return window.localStorage.getItem("useMockData") === "true";
};

export const getMockScopeData = <TScope extends StateScope>(
  scope: TScope,
): StateScopeDataMap[TScope] => {
  switch (scope) {
    case "movies":
      return deepClone(mockMovies) as StateScopeDataMap[TScope];
    case "messages":
      return deepClone(mockMessages) as StateScopeDataMap[TScope];
    case "places":
      return deepClone(mockPlaces) as StateScopeDataMap[TScope];
    case "suggestions":
      return deepClone(mockSuggestions) as StateScopeDataMap[TScope];
    case "placeSuggestions":
      return deepClone(mockPlaceSuggestions) as StateScopeDataMap[TScope];
    case "quiz":
      return deepClone(mockQuizData) as StateScopeDataMap[TScope];
    case "matchmaker":
      return deepClone(mockMatchmakerGame) as StateScopeDataMap[TScope];
    case "pins":
      return deepClone(mockPins) as StateScopeDataMap[TScope];
    case "spinHistory":
      return deepClone(mockSpinHistory) as StateScopeDataMap[TScope];
    case "dailySpin":
      return deepClone(mockDailySpin) as StateScopeDataMap[TScope];
    default:
      return getDefaultScopeData(scope);
  }
};
