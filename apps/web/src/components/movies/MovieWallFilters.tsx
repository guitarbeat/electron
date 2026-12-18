import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { TopFramePanel, useTopFrame } from "@/app/TopFramePanels";
import {
  useExclusiveNotch,
  useNotchDismiss,
  useSettingsNotchCommands,
} from "@/app/dynamicNotch";
import { useNotchContext, useNotchSlot } from "@/app/notchContextValue";
import {
  ArrowDownAZ,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Dices,
  Eye,
  Film,
  Layers,
  RotateCcw,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Star,
  Tag,
  Tv,
  Video,
  X,
} from "lucide-react";
import { WatchStatusArtwork } from "./shared";
import { SlidingSegments } from "./shared";
import { getGenreLook } from "./movieWallUtils";
import { USER_PHOTOS, type Movie, type User } from "@/shared/types";
import { MAIN_SCREEN_ELECTRA_EXPRESSIONS } from "@/branding";
import { PixelNotchIcon } from "@/components/ui/PixelNotchIcons";
import { StremioSyncSection } from "./StremioSyncSection";
import {
  burstConfetti,
  cycleProgressFilter,
  DEFAULT_MOVIE_WALL_FILTERS,
  getMovieWallGenreCounts,
  getMovieWallGenres,
  getMovieWallOptionCounts,
  hasActiveMovieWallFilters,
  type MovieFormatFilter,
  type MovieProgressFilter,
  type MovieSortOrder,
  type MovieStatusPreset,
  type MovieWallFilterState,
} from "./movieWallUtils";

interface MovieWallFiltersProps {
  movies: Movie[];
  filters: MovieWallFilterState;
  resultCount: number;
  onChange: (filters: MovieWallFilterState) => void;
  /** Opens a random title directly from the current view (prefers unwatched queue). */
  onPickRandom?: () => void;
  hasSearch?: boolean;
  /** View, Pick a movie, and sound controls shown under the filters in the same menu. */
  settingsSlot?: React.ReactNode;
  /** Wall density, column stepper, spacing, corner, and title customization controls. */
  wallLayoutSlot?: React.ReactNode;
}

const formatLabels: Record<MovieFormatFilter, string> = {
  all: "All Formats",
  movie: "Films",
  series: "TV Shows",
  youtube: "YouTube",
};

const progressLabels: Record<MovieProgressFilter, string> = {
  all: "Any",
  unwatched: "Queue",
  watching: "Watching",
  watched: "Seen",
};

const WATCH_STATUS_OPTIONS = [
  { value: "queue", artwork: "queue", label: "Queue", description: "Unwatched by both people" },
  { value: "in_progress", artwork: "watching", label: "Watching", description: "Started by either person" },
  { value: "both_watched", artwork: "seen", label: "Seen", description: "Completed by both people" },
] as const;

const FORMAT_CARTRIDGES: Array<{
  value: MovieFormatFilter;
  label: string;
  icon: typeof Layers;
}> = [
  { value: "all", label: "All", icon: Layers },
  { value: "movie", label: "Films", icon: Film },
  { value: "series", label: "Shows", icon: Tv },
  { value: "youtube", label: "YouTube", icon: Video },
];

const PERSON_STATUSES = [
  { status: "all", label: "Any" },
  { status: "unwatched", label: "Queue" },
  { status: "watching", label: "Watching" },
  { status: "watched", label: "Seen" },
] as const;

const STATUS_GLYPHS: Record<Exclude<MovieProgressFilter, "all">, React.ReactNode> = {
  unwatched: <Clock size={9} strokeWidth={3} />,
  watching: <Eye size={9} strokeWidth={3} />,
  watched: <Check size={9} strokeWidth={3} />,
};

const PARTNER_CONFIG: Record<
  User,
  {
    playerTag: string;
    avatarSrc: string;
    mainAvatarSrc: string;
    toneClass: string;
  }
> = {
  Aaron: {
    playerTag: "P1",
    avatarSrc: USER_PHOTOS.Aaron,
    mainAvatarSrc: USER_PHOTOS.Aaron,
    toneClass: "is-aaron",
  },
  Electra: {
    playerTag: "P2",
    avatarSrc: USER_PHOTOS.Electra,
    mainAvatarSrc: MAIN_SCREEN_ELECTRA_EXPRESSIONS.idle,
    toneClass: "is-electra",
  },
};

const SORT_OPTIONS: Array<{
  value: MovieSortOrder;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof Calendar;
}> = [
  {
    value: "recent",
    label: "Date Added",
    shortLabel: "Date Added",
    description: "Newest additions first",
    icon: Calendar,
  },
  {
    value: "alpha",
    label: "Alphabetical",
    shortLabel: "A–Z",
    description: "Title alphabetical order (A to Z)",
    icon: ArrowDownAZ,
  },
  {
    value: "genre",
    label: "Genre",
    shortLabel: "Genre",
    description: "Grouped by genre category",
    icon: Tag,
  },
  {
    value: "rating",
    label: "IMDb Rating",
    shortLabel: "IMDb",
    description: "Highest rated titles first",
    icon: Star,
  },
];

const SETTINGS_TAB_ORDER = ["filters", "genres", "settings"] as const;
type SettingsTabId = (typeof SETTINGS_TAB_ORDER)[number];

export const MovieWallFilters: React.FC<MovieWallFiltersProps> = ({
  movies,
  filters,
  resultCount,
  onChange,
  onPickRandom,
  hasSearch = false,
  settingsSlot,
  wallLayoutSlot,
}) => {
  const { modalOpen } = useTopFrame();
  const { notifyTabChange, hasCustomPositions, resetNotchPositions } =
    useNotchContext();
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  useExclusiveNotch("settings", isOpen, () => setIsOpen(false));
  useNotchSlot("settings", {
    isOpen,
    onOpen: () => setIsOpen(true),
    onClose: () => setIsOpen(false),
    onToggle: () => setIsOpen((prev) => !prev),
    panelOrigin: "filters",
  });

  const genres = React.useMemo(() => getMovieWallGenres(movies), [movies]);
  const genreCounts = React.useMemo(
    () => getMovieWallGenreCounts(movies),
    [movies],
  );
  const optionCounts = React.useMemo(
    () => getMovieWallOptionCounts(movies),
    [movies],
  );

  const isActive = hasActiveMovieWallFilters(filters);
  const activeWatchStatus = WATCH_STATUS_OPTIONS.find((status) => status.value === filters.statusPreset);
  const focusWatchStatus = activeWatchStatus?.value ?? WATCH_STATUS_OPTIONS[0].value;

  const currentSort = filters.sortBy ?? "recent";
  const isAaronFiltered =
    filters.Aaron !== "all" || filters.addedBy === "Aaron";
  const isElectraFiltered =
    filters.Electra !== "all" || filters.addedBy === "Electra";

  const shouldReduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = React.useState<SettingsTabId>("filters");
  const [tabDirection, setTabDirection] = React.useState<1 | -1>(1);
  const [isGenresExpanded, setIsGenresExpanded] = React.useState(false);
  const tabRefs = React.useRef<Record<SettingsTabId, HTMLButtonElement | null>>({
    filters: null,
    genres: null,
    settings: null,
  });

  const selectTab = React.useCallback(
    (nextTab: SettingsTabId) => {
      if (nextTab === activeTab) return;
      const prevIdx = SETTINGS_TAB_ORDER.indexOf(activeTab);
      const nextIdx = SETTINGS_TAB_ORDER.indexOf(nextTab);
      const direction: 1 | -1 = nextIdx >= prevIdx ? 1 : -1;
      setTabDirection(direction);
      setActiveTab(nextTab);
      notifyTabChange("settings", direction, nextTab);
    },
    [activeTab, notifyTabChange],
  );

  const handleTabListKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const currentIdx = SETTINGS_TAB_ORDER.indexOf(activeTab);
      let nextIdx = currentIdx;
      if (event.key === "ArrowRight") nextIdx = (currentIdx + 1) % SETTINGS_TAB_ORDER.length;
      else if (event.key === "ArrowLeft") nextIdx = (currentIdx - 1 + SETTINGS_TAB_ORDER.length) % SETTINGS_TAB_ORDER.length;
      else if (event.key === "Home") nextIdx = 0;
      else if (event.key === "End") nextIdx = SETTINGS_TAB_ORDER.length - 1;
      const nextTab = SETTINGS_TAB_ORDER[nextIdx];
      event.preventDefault();
      event.stopPropagation();
      selectTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    },
    [activeTab, selectTab],
  );

  const isTvRuntime =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("is-tv-runtime");
  const tabPillTransition = shouldReduceMotion
    ? { duration: 0 }
    : isTvRuntime
      ? { type: "spring" as const, stiffness: 460, damping: 36, mass: 0.65 }
      : { type: "spring" as const, stiffness: 420, damping: 32, mass: 0.7 };
  const tabPanelTransition = shouldReduceMotion
    ? { duration: 0.12 }
    : isTvRuntime
      ? { type: "spring" as const, stiffness: 460, damping: 36, mass: 0.6 }
      : { type: "spring" as const, stiffness: 400, damping: 32, mass: 0.65 };

  const hasFiltersActive = Boolean(
    activeWatchStatus ||
    filters.Aaron !== "all" ||
    filters.Electra !== "all" ||
    filters.addedBy !== "all" ||
    filters.format !== "all"
  );
  const hasGenresActive = Boolean(
    filters.genre !== "all" ||
    (filters.sortBy && filters.sortBy !== "recent")
  );

  const visibleGenreCounts = React.useMemo(() => {
    if (isGenresExpanded || genreCounts.length <= 7) return genreCounts;
    const top = genreCounts.slice(0, 7);
    if (
      filters.genre !== "all" &&
      !top.some((item) => item.genre.toLowerCase() === filters.genre.toLowerCase())
    ) {
      const selectedItem = genreCounts.find(
        (item) => item.genre.toLowerCase() === filters.genre.toLowerCase(),
      );
      if (selectedItem) return [...top, selectedItem];
    }
    return top;
  }, [genreCounts, isGenresExpanded, filters.genre]);

  useNotchDismiss({
    isOpen,
    disabled: modalOpen,
    insideRefs: [rootRef, panelRef],
    onDismiss: () => setIsOpen(false),
  });

  // Controls that open another panel (Pick a movie) close this menu first.
  React.useEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;
    const handleClick = (event: MouseEvent) => {
      // Defer so React still delivers the click to the control before this panel unmounts.
      if ((event.target as Element | null)?.closest("[data-closes-settings]")) window.setTimeout(() => setIsOpen(false), 0);
    };
    panel.addEventListener("click", handleClick);
    return () => panel.removeEventListener("click", handleClick);
  }, [isOpen]);

  useSettingsNotchCommands(
    () => setIsOpen(true),
    () => setIsOpen((prev) => !prev),
  );

  const update = <K extends keyof MovieWallFilterState>(
    key: K,
    value: MovieWallFilterState[K],
  ) => {
    onChange({ ...filters, [key]: value });
  };

  const handleSelectCouplePreset = (preset: MovieStatusPreset) => {
    const currentPreset = filters.statusPreset ?? "all";
    const nextPreset =
      preset !== "all" && currentPreset === preset ? "all" : preset;
    onChange({
      ...filters,
      statusPreset: nextPreset,
      // Clear individual viewer progress overrides so the couple preset applies cleanly
      Aaron: "all",
      Electra: "all",
    });
  };

  const handleSelectViewerProgress = (
    user: User,
    status: MovieProgressFilter,
  ) => {
    onChange({
      ...filters,
      [user]: status,
      // Clear couple preset if setting individual viewer progress
      statusPreset: "all",
    });
  };

  const handleCycleViewerProgress = (user: User) => {
    onChange({ ...filters, [user]: cycleProgressFilter(filters[user]), statusPreset: "all" });
  };

  const clearAll = () => onChange({ ...DEFAULT_MOVIE_WALL_FILTERS, sortBy: filters.sortBy });

  const handleToggleAddedBy = (user: User) => {
    const nextAddedBy = filters.addedBy === user ? "all" : user;
    update("addedBy", nextAddedBy);
  };

  const duoQueueCounts = React.useMemo(() => {
    const counts: Record<User, number> = { Aaron: 0, Electra: 0 };
    for (const movie of movies) {
      const isQueued =
        movie.watchedBy.length === 0 && (movie.watchingBy?.length ?? 0) === 0;
      if (!isQueued) continue;
      if (movie.addedBy === "Aaron") counts.Aaron += 1;
      if (movie.addedBy === "Electra") counts.Electra += 1;
    }
    return counts;
  }, [movies]);

  const handleToggleDuoQueue = (user: User) => {
    const isSelected =
      filters.statusPreset === "queue" &&
      filters.addedBy === user &&
      filters.Aaron === "all" &&
      filters.Electra === "all";
    if (isSelected) {
      onChange({
        ...filters,
        statusPreset: "all",
        addedBy: "all",
        Aaron: "all",
        Electra: "all",
      });
      return;
    }
    onChange({
      ...filters,
      statusPreset: "queue",
      addedBy: user,
      Aaron: "all",
      Electra: "all",
    });
  };

  // Build active filter tags for quick 1-click removal
  const activeTags: Array<{
    id: string;
    label: string;
    tone: "default" | "aaron" | "electra" | "couple" | "format";
    avatarSrc?: string;
    onRemove: () => void;
  }> = [];

  if (filters.query?.trim()) {
    activeTags.push({
      id: "query",
      label: `"${filters.query.trim()}"`,
      tone: "default",
      onRemove: () => update("query", ""),
    });
  }

  if (filters.Aaron !== "all") {
    activeTags.push({
      id: "Aaron",
      label: `Aaron: ${progressLabels[filters.Aaron]}`,
      tone: "aaron",
      avatarSrc: PARTNER_CONFIG.Aaron.mainAvatarSrc,
      onRemove: () => update("Aaron", "all"),
    });
  }

  if (filters.Electra !== "all") {
    activeTags.push({
      id: "Electra",
      label: `Electra: ${progressLabels[filters.Electra]}`,
      tone: "electra",
      avatarSrc: PARTNER_CONFIG.Electra.mainAvatarSrc,
      onRemove: () => update("Electra", "all"),
    });
  }

  if (filters.addedBy !== "all") {
    const addedUser = filters.addedBy;
    activeTags.push({
      id: "addedBy",
      label: `Picked by ${addedUser}`,
      tone: addedUser === "Aaron" ? "aaron" : "electra",
      avatarSrc: PARTNER_CONFIG[addedUser].mainAvatarSrc,
      onRemove: () => update("addedBy", "all"),
    });
  }

  if (filters.format !== "all") {
    activeTags.push({
      id: "format",
      label: formatLabels[filters.format],
      tone: "format",
      onRemove: () => update("format", "all"),
    });
  }

  if (filters.genre !== "all") {
    activeTags.push({
      id: "genre",
      label: filters.genre,
      tone: "default",
      onRemove: () => update("genre", "all"),
    });
  }

  return (
    <div
      ref={rootRef}
      className={`movie-wall-filters${hasSearch ? " movie-wall-filters--below-search" : ""}`}
    >
      {/* Tactile Y2K Filter Deck trigger button */}
      <button
        type="button"
        className={`movie-wall-filters__trigger movie-wall-filters__trigger--artwork${isActive ? " is-active" : ""}${isOpen ? " is-open" : ""}`}
        aria-expanded={isOpen}
        aria-controls="movie-wall-filter-panel"
        data-notch-trigger="bottom"
        data-notch-tip={
          activeWatchStatus
            ? `Filters · ${activeWatchStatus.label}`
            : isActive && activeTags.length > 0
              ? `Filters · ${activeTags.length} active`
              : "Filters & Settings"
        }
        aria-label={activeWatchStatus ? `Filters, ${activeWatchStatus.label}` : "Filters"}
        {...(activeWatchStatus ? { "data-watch-status": activeWatchStatus.artwork } : {})}
        onClick={() => {
          setIsOpen((open) => !open);
        }}
      >
        {activeWatchStatus ? (
          <WatchStatusArtwork
            status={activeWatchStatus.artwork}
            className="movie-wall-filters__trigger-art"
          />
        ) : (
          <PixelNotchIcon
            name="sliders"
            className="movie-wall-filters__trigger-art"
          />
        )}
        <span className="movie-wall-filters__trigger-label">
          {activeWatchStatus ? activeWatchStatus.label : "Filters"}
          {activeWatchStatus ? (
            <span className="movie-wall-filters__trigger-count">{optionCounts.presets[activeWatchStatus.value]}</span>
          ) : isActive && activeTags.length > 0 ? (
            <span
              className="movie-wall-filters__trigger-count movie-wall-filters__trigger-count--active"
              title={`${activeTags.length} active ${activeTags.length === 1 ? "filter" : "filters"}`}
            >
              {activeTags.length}
            </span>
          ) : null}
        </span>

        {isActive && (!activeWatchStatus || activeTags.length > 0) ? (
          <span className="movie-wall-filters__active-badge" aria-hidden="true">
            {activeTags.length > 0 ? activeTags.length : "•"}
          </span>
        ) : null}

        {/* Mini avatar pips when Aaron or Electra filters are active */}
        {isAaronFiltered || isElectraFiltered ? (
          <span
            className="movie-wall-filters__trigger-avatars"
            aria-hidden="true"
          >
            {isAaronFiltered ? (
              <img
                src={PARTNER_CONFIG.Aaron.mainAvatarSrc}
                alt=""
                className="movie-wall-filters__trigger-avatar is-aaron"
              />
            ) : null}
            {isElectraFiltered ? (
              <img
                src={PARTNER_CONFIG.Electra.mainAvatarSrc}
                alt=""
                className="movie-wall-filters__trigger-avatar is-electra"
              />
            ) : null}
          </span>
        ) : null}
      </button>

      {/* Color-coded active tags ribbon anchored along bottom edge when Settings panel is closed */}
      {activeTags.length > 0 && !isOpen ? (
        <div
          className="movie-wall-filters__tags"
          role="list"
          aria-label="Active filters"
        >
          {activeTags.map((tag) => (
            <button
              key={tag.id}
              type="button"
              className={`movie-wall-filters__tag movie-wall-filters__tag--${tag.tone}`}
              onClick={tag.onRemove}
              title={`Remove ${tag.label} filter`}
              aria-label={`Remove ${tag.label} filter`}
            >
              {tag.avatarSrc ? (
                <img
                  src={tag.avatarSrc}
                  alt=""
                  className="movie-wall-filters__tag-avatar"
                  aria-hidden="true"
                />
              ) : null}
              <span>{tag.label}</span>
              <X size={11} aria-hidden="true" />
            </button>
          ))}
          {activeTags.length > 1 ? (
            <button
              type="button"
              className="movie-wall-filters__tag movie-wall-filters__tag--clear-all"
              onClick={clearAll}
              title="Clear all filters"
              aria-label="Clear all filters"
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>Reset</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {isOpen ? (
        <TopFramePanel name="filters">
        <div
          ref={panelRef}
          id="movie-wall-filter-panel"
          className="movie-wall-filters__panel settings-menu"
          role="dialog"
          aria-labelledby="settings-menu-title"
          data-notch-panel="settings"
        >
          <header className="settings-menu__header" data-swipe-handle="">
            <h2 id="settings-menu-title" className="settings-menu__title">Filters &amp; Settings</h2>
            <span className="settings-menu__result" aria-live="polite">
              {resultCount} {resultCount === 1 ? "title" : "titles"}
            </span>
            <button
              type="button"
              className="settings-menu__close"
              onClick={() => setIsOpen(false)}
              data-tv-close
              aria-label="Close settings"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </header>

          {/* Tab Navigation */}
          <div
            className="settings-menu__tabs"
            role="tablist"
            tabIndex={-1}
            aria-label="Settings and filter sections"
            onKeyDown={handleTabListKeyDown}
          >
            {(
              [
                {
                  id: "filters" as const,
                  label: "Filters",
                  icon: SlidersHorizontal,
                  hasPip: hasFiltersActive,
                },
                {
                  id: "genres" as const,
                  label: "Genres & Sort",
                  icon: Tag,
                  hasPip: hasGenresActive,
                },
                {
                  id: "settings" as const,
                  label: "Preferences",
                  icon: Settings,
                  hasPip: false,
                },
              ]
            ).map(({ id, label, icon: TabIcon, hasPip }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(node) => {
                    tabRefs.current[id] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${id}`}
                  className={`settings-menu__tab-btn${selected ? " is-active" : ""}`}
                  onClick={() => selectTab(id)}
                >
                  {selected ? (
                    <motion.span
                      layoutId="settings-notch-active-tab"
                      className="settings-menu__tab-pill"
                      aria-hidden="true"
                      transition={tabPillTransition}
                    />
                  ) : null}
                  <span className="settings-menu__tab-content">
                    <TabIcon size={12} aria-hidden="true" />
                    <span>{label}</span>
                    {hasPip ? <span className="settings-menu__tab-pip" aria-hidden="true" /> : null}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Tab Panel with subtle directional spring transition */}
          {activeTab === "filters" ? (
          <motion.div
            key="panel-filters"
            role="tabpanel"
            id="panel-filters"
            aria-labelledby="tab-filters"
            className="settings-menu__tabpanel"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, x: tabDirection * (isTvRuntime ? 8 : 12) }
            }
            animate={{ opacity: 1, x: 0 }}
            transition={tabPanelTransition}
          >
            <section className="settings-menu__section" data-tone="status" aria-labelledby="settings-menu-status">
              <h3 id="settings-menu-status" className="settings-menu__label">Both of you</h3>
              <div
                className="settings-menu__status-chips"
                role="group"
                aria-label="Watch status filters"
              >
                {WATCH_STATUS_OPTIONS.map((status) => {
                  const isSelected = activeWatchStatus?.value === status.value;
                  const count = optionCounts.presets[status.value];
                  const isEmpty = count === 0;
                  return (
                    <button
                      key={status.value}
                      type="button"
                      className={`settings-menu__status-chip${isSelected ? " is-active" : ""}${isEmpty ? " is-empty" : ""}`}
                      data-status-tone={status.artwork}
                      aria-pressed={isSelected}
                      aria-label={`${status.label}: ${count} titles`}
                      title={status.description}
                      data-tv-autofocus={status.value === focusWatchStatus ? "" : undefined}
                      onClick={() => handleSelectCouplePreset(status.value)}
                    >
                      <WatchStatusArtwork status={status.artwork} className="settings-menu__status-art" />
                      <span className="settings-menu__status-chip-label">{status.label}</span>
                      <span key={count} className="settings-menu__count">{count}</span>
                      <span className="settings-menu__reaction" data-kind={status.artwork} aria-hidden="true"><i /><i /><i /></span>
                    </button>
                  );
                })}
              </div>
              {movies.length > 0 &&
              (duoQueueCounts.Aaron > 0 || duoQueueCounts.Electra > 0) ? (
                <div
                  className="settings-menu__duo-shortcuts"
                  role="group"
                  aria-label="Quick duo queues"
                >
                  {(["Aaron", "Electra"] as const).map((user) => {
                    const count = duoQueueCounts[user];
                    if (count === 0) return null;
                    const active =
                      filters.statusPreset === "queue" &&
                      filters.addedBy === user &&
                      filters.Aaron === "all" &&
                      filters.Electra === "all";
                    return (
                      <button
                        key={user}
                        type="button"
                        className={`settings-menu__duo-btn is-${user.toLowerCase()}${active ? " is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => handleToggleDuoQueue(user)}
                      >
                        <img
                          src={PARTNER_CONFIG[user].avatarSrc}
                          alt=""
                          aria-hidden="true"
                          className="settings-menu__duo-avatar"
                        />
                        <span>{user}&rsquo;s queue</span>
                        <span className="settings-menu__count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>

            <section className="settings-menu__section" data-tone="people" aria-labelledby="settings-menu-people">
              <h3 id="settings-menu-people" className="settings-menu__label">Who&rsquo;s watching?</h3>
              <div className="settings-menu__people">
                {(["Aaron", "Electra"] as const).map((user) => {
                  const cfg = PARTNER_CONFIG[user];
                  const isPickedByUser = filters.addedBy === user;
                  return (
                    <div key={user} className={`settings-menu__person ${cfg.toneClass}`}>
                      <button
                        type="button"
                        className="settings-menu__person-name"
                        onClick={() => handleCycleViewerProgress(user)}
                        aria-label={`Cycle ${user} watch status filter. Currently ${progressLabels[filters[user]]}`}
                        title={`Cycle ${user}'s watch status`}
                      >
                        <span key={`${filters[user]}-${isPickedByUser}`} className="settings-menu__avatar-wrap" data-status={filters[user]}>
                          <img src={cfg.avatarSrc} alt="" className="settings-menu__avatar" />
                          {filters[user] === "watching" || filters[user] === "watched" || isPickedByUser ? (
                            <span className="settings-menu__avatar-fx" data-kind={filters[user] === "watching" ? "watching" : filters[user] === "watched" ? "seen" : "picked"} aria-hidden="true"><i /><i /><i /></span>
                          ) : null}
                          {filters[user] !== "all" ? (
                            <span className="settings-menu__avatar-badge" aria-hidden="true">
                              {STATUS_GLYPHS[filters[user]]}
                            </span>
                          ) : null}
                        </span>
                        {user}
                      </button>
                      <SlidingSegments
                        label={`${user} watch status`}
                        value={filters[user]}
                        onSelect={(status) => handleSelectViewerProgress(user, status)}
                        options={PERSON_STATUSES.map(({ status, label }) => {
                          const count = optionCounts.viewers[user][status];
                          return {
                            value: status,
                            tone: user.toLowerCase(),
                            ariaLabel: status === "all" ? `${user}: any status` : `${user}: ${label}, ${count} titles`,
                            empty: status !== "all" && count === 0,
                            content: (
                              <>
                                <span>{label}</span>
                                {status !== "all" ? <span key={count} className="settings-menu__count">{count}</span> : null}
                              </>
                            ),
                          };
                        })}
                      />
                      <button
                        type="button"
                        className={`settings-menu__opt settings-menu__picked${isPickedByUser ? " is-active" : ""}`}
                        onClick={() => handleToggleAddedBy(user)}
                        aria-pressed={isPickedByUser}
                        aria-label={`Picked by ${user}: ${optionCounts.addedBy[user]} titles`}
                      >
                        <Star size={12} aria-hidden="true" />
                        <span>Picked</span>
                        <span key={optionCounts.addedBy[user]} className="settings-menu__count">{optionCounts.addedBy[user]}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="settings-menu__section" data-tone="format" aria-labelledby="settings-menu-format">
              <h3 id="settings-menu-format" className="settings-menu__label">What kind</h3>
              <SlidingSegments
                label="Format"
                value={filters.format}
                onSelect={(value) => update("format", value)}
                options={FORMAT_CARTRIDGES.filter(
                  ({ value }) => value === "all" || optionCounts.formats[value] > 0 || filters.format === value,
                ).map(({ value, label, icon: Icon }) => ({
                  value,
                  content: (
                    <>
                      <Icon size={12} aria-hidden="true" />
                      <span>{label}</span>
                      <span key={optionCounts.formats[value]} className="settings-menu__count">{optionCounts.formats[value]}</span>
                    </>
                  ),
                }))}
              />
            </section>

            {movies.length > 0 ? (
              <section
                className="settings-menu__section settings-menu__tonight-section"
                data-tone="tonight"
                aria-labelledby="settings-menu-tonight"
              >
                <div className="settings-menu__tonight-head">
                  <h3 id="settings-menu-tonight" className="settings-menu__label">
                    Tonight&rsquo;s pick
                  </h3>
                  <span className="settings-menu__tonight-meta">
                    {optionCounts.presets.queue} ready in queue
                  </span>
                </div>
                <div className="settings-menu__tonight-actions">
                  {onPickRandom ? (
                    <button
                      type="button"
                      className="settings-menu__tonight-btn settings-menu__tonight-btn--primary"
                      data-closes-settings=""
                      onClick={(event) => {
                        burstConfetti(event.currentTarget);
                        onPickRandom();
                      }}
                    >
                      <Shuffle size={15} aria-hidden="true" />
                      <span>Surprise me</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="settings-menu__tonight-btn"
                    data-closes-settings=""
                    onClick={(event) => {
                      burstConfetti(event.currentTarget);
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(
                          new CustomEvent("open-picker-experience"),
                        );
                      }
                    }}
                  >
                    <Dices size={15} aria-hidden="true" />
                    <span>Spin wheel</span>
                  </button>
                </div>
              </section>
            ) : null}
          </motion.div>
          ) : null}

          {/* Tab 2: Genres & Sort */}
          {activeTab === "genres" ? (
          <motion.div
            key="panel-genres"
            role="tabpanel"
            id="panel-genres"
            aria-labelledby="tab-genres"
            className="settings-menu__tabpanel"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, x: tabDirection * (isTvRuntime ? 8 : 12) }
            }
            animate={{ opacity: 1, x: 0 }}
            transition={tabPanelTransition}
          >
            <section className="settings-menu__section" data-tone="sort" aria-labelledby="settings-menu-sort">
              <h3 id="settings-menu-sort" className="settings-menu__label">Line &rsquo;em up</h3>
              <SlidingSegments
                label="Sort by"
                value={currentSort}
                onSelect={(value) => update("sortBy", value)}
                options={SORT_OPTIONS.map((opt) => ({
                  value: opt.value,
                  title: opt.description,
                  content: (
                    <>
                      <opt.icon size={12} aria-hidden="true" />
                      <span>{opt.shortLabel}</span>
                    </>
                  ),
                }))}
              />
            </section>

            {genres.length > 0 ? (
              <section className="settings-menu__section" data-tone="genre" aria-labelledby="settings-menu-genre">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h3 id="settings-menu-genre" className="settings-menu__label">Genre vibes</h3>
                  {genreCounts.length > 7 ? (
                    <button
                      type="button"
                      className="settings-menu__genres-toggle"
                      onClick={() => setIsGenresExpanded((prev) => !prev)}
                      aria-expanded={isGenresExpanded}
                    >
                      <span>{isGenresExpanded ? "Show fewer" : `All ${genreCounts.length} genres`}</span>
                      {isGenresExpanded ? <ChevronUp size={11} aria-hidden="true" /> : <ChevronDown size={11} aria-hidden="true" />}
                    </button>
                  ) : null}
                </div>
                <div className="settings-menu__chips" role="radiogroup" aria-label="Genre">
                  <button
                    type="button"
                    role="radio"
                    className={`settings-menu__chip${filters.genre === "all" ? " is-active" : ""}`}
                    style={{ "--chip-hue": 42 } as React.CSSProperties}
                    onClick={() => update("genre", "all")}
                    aria-checked={filters.genre === "all"}
                  >
                    <span className="settings-menu__chip-icon" aria-hidden="true">🍿</span>
                    <span>All</span>
                    <span className="settings-menu__count">{movies.length}</span>
                  </button>
                  {visibleGenreCounts.map(({ genre, count }) => {
                    const isSelected = filters.genre.toLowerCase() === genre.toLowerCase();
                    const look = getGenreLook(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        role="radio"
                        className={`settings-menu__chip${isSelected ? " is-active" : ""}`}
                        style={{ "--chip-hue": look.hue } as React.CSSProperties}
                        onClick={() => update("genre", genre)}
                        aria-checked={isSelected}
                      >
                        <span className="settings-menu__chip-icon" aria-hidden="true">{look.emoji}</span>
                        <span>{genre}</span>
                        <span key={count} className="settings-menu__count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </motion.div>
          ) : null}

          {/* Tab 3: App Settings */}
          {activeTab === "settings" ? (
          <motion.div
            key="panel-settings"
            role="tabpanel"
            id="panel-settings"
            aria-labelledby="tab-settings"
            className="settings-menu__tabpanel"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, x: tabDirection * (isTvRuntime ? 8 : 12) }
            }
            animate={{ opacity: 1, x: 0 }}
            transition={tabPanelTransition}
          >
            {wallLayoutSlot ? (
              <section
                className="settings-menu__section"
                data-tone="wall"
                aria-labelledby="settings-menu-wall-layout"
              >
                <h3 id="settings-menu-wall-layout" className="settings-menu__label">
                  Wall Layout
                </h3>
                {wallLayoutSlot}
              </section>
            ) : null}
            {settingsSlot ? (
              <section className="settings-menu__section" aria-labelledby="settings-menu-view">
                <h3 id="settings-menu-view" className="settings-menu__label">Preferences &amp; Display</h3>
                <div className="settings-menu__view">{settingsSlot}</div>
                <p className="settings-menu__outline-key">
                  <span className="settings-menu__outline-swatch" aria-hidden="true" />
                  <span>
                    <strong className="settings-menu__outline-aaron">Aaron</strong> left &middot;{" "}
                    <strong className="settings-menu__outline-electra">Electra</strong> right &middot; pulse = watching
                  </span>
                </p>
              </section>
            ) : null}
            <StremioSyncSection />
            {hasCustomPositions ? (
              <section className="settings-menu__section" aria-labelledby="settings-menu-notches">
                <h3 id="settings-menu-notches" className="settings-menu__label">Notch Layout</h3>
                <button
                  type="button"
                  className="settings-menu__opt"
                  onClick={resetNotchPositions}
                >
                  Reset notch positions
                </button>
              </section>
            ) : null}
          </motion.div>
          ) : null}

          {isActive ? (
            <footer className="settings-menu__footer">
              <button
                type="button"
                className="settings-menu__reset-btn"
                onClick={clearAll}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            </footer>
          ) : null}
        </div>
        </TopFramePanel>
      ) : null}
    </div>
  );
};

export default MovieWallFilters;

