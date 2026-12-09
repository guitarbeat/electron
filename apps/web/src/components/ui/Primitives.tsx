import React, { useCallback, useId, useMemo, useState } from "react";
import type { CSSProperties, FC, ReactNode } from "react";
import { WatchStatusArtwork } from "./WatchStatusArtwork";
import { Y2kPlaceholderGraphic } from "./ResilientImage";
import { USER_PHOTOS } from "@/shared/types";
import type { MainTab } from "@/shared/types";
import {
  colors,
  shadows,
  spacing,
  typography,
  radius,
  motion as motionToken,
} from "@/theme/tokens";
import {
  getSyncBannerContent,
  shouldShowSyncBanner,
  type SyncBannerProps,
} from "./uiUtils";
import { Spinner } from "@/common/Icons";
import { useCardTilt } from "@/hooks/ui/useCardTilt";
import { useAudio } from "@/hooks/ui/useAudio";
import {
  WORKSPACE_LOADING_COPY,
  WORKSPACE_TAB_CONTAINER,
} from "@/utils/browser";
import { cn, getCatPosterUrl } from "@/utils";
import { fetchWikipediaPosterOrSummary } from "@/services/metadata";
import {
  NOTCH_REGISTRY,
  getNotchFilletAlign,
  getNotchMemberStyleVars,
  getNotchSlotRestWidthExpr,
  getNotchSurfaceEdge,
} from "@/app/dynamicNotch";
import { useNotchContext } from "@/app/notchContextValue";

// ─── Shared UI Config Types ───────────────────────────────────────────────────

export type SortOrder = "recent" | "alpha" | "rating";

export interface BentoSortChipConfig {
  value: SortOrder;
  label: string;
}

export interface BentoStatTileConfig {
  id: string;
  label: string;
  count: number;
  icon: React.ReactNode;
  sectionId: string;
  tone?: "default" | "incoming" | "completed";
}

export interface MagicToggleOption<T extends string> {
  value: T;
  label: React.ReactNode;
  /** Used when label is icon-only or abbreviated on small screens. */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

// ─── MediaPoster ──────────────────────────────────────────────────────────────

interface MediaPosterProps {
  title: string;
  posterUrl?: string;
  year?: string;
  id?: string;
  className?: string;
  priority?: boolean;
}

const CACHED_LOADED_POSTERS = new Set<string>();

export const MediaPoster: React.FC<MediaPosterProps> = ({
  title,
  posterUrl,
  year,
  id,
  className = "",
  priority = false,
}) => {
  const [wikiPosterUrl, setWikiPosterUrl] = React.useState<string | null>(null);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  const fallbackCatUrl = React.useMemo(() => {
    return getCatPosterUrl(id || title);
  }, [id, title]);

  const effectivePosterUrl =
    posterUrl && posterUrl !== "N/A" ? posterUrl : wikiPosterUrl;

  const [hasImageError, setHasImageError] = React.useState(false);
  const [hasFallbackError, setHasFallbackError] = React.useState(false);

  // Auto-fetch real poster from Wikipedia when movie poster is missing or "N/A"
  React.useEffect(() => {
    let isCancelled = false;
    if (!posterUrl || posterUrl === "N/A") {
      void fetchWikipediaPosterOrSummary(title, year).then((result) => {
        if (!isCancelled && result?.posterUrl) {
          setWikiPosterUrl(result.posterUrl);
        }
      });
    } else {
      setWikiPosterUrl(null);
    }
    return () => {
      isCancelled = true;
    };
  }, [title, year, posterUrl]);

  React.useEffect(() => {
    setHasImageError(false);
    setHasFallbackError(false);
  }, [effectivePosterUrl]);

  const primarySrc = effectivePosterUrl;
  const isCatFallback = !primarySrc || hasImageError;
  const activeSrc = isCatFallback ? fallbackCatUrl : primarySrc;

  const [isLoaded, setIsLoaded] = React.useState<boolean>(() => {
    return Boolean(activeSrc && CACHED_LOADED_POSTERS.has(activeSrc));
  });

  React.useEffect(() => {
    if (activeSrc && CACHED_LOADED_POSTERS.has(activeSrc)) {
      setIsLoaded(true);
      return;
    }
    if (
      imgRef.current &&
      imgRef.current.complete &&
      imgRef.current.naturalWidth > 0
    ) {
      setIsLoaded(true);
      if (activeSrc) CACHED_LOADED_POSTERS.add(activeSrc);
    } else {
      setIsLoaded(false);
    }
  }, [activeSrc]);

  const handleImageError = async () => {
    if (!hasImageError && !wikiPosterUrl) {
      try {
        const wiki = await fetchWikipediaPosterOrSummary(title, year);
        if (wiki?.posterUrl && wiki.posterUrl !== effectivePosterUrl) {
          setWikiPosterUrl(wiki.posterUrl);
          setIsLoaded(false);
          return;
        }
      } catch {
        // Fall through to cat fallback
      }
    }

    if (!hasImageError) {
      setHasImageError(true);
      setIsLoaded(false);
    } else {
      setHasFallbackError(true);
      setIsLoaded(true);
    }
  };

  const handleImageLoad = () => {
    if (activeSrc) {
      CACHED_LOADED_POSTERS.add(activeSrc);
    }
    setIsLoaded(true);
  };

  if (hasFallbackError || (!activeSrc && hasImageError)) {
    return (
      <div className={`media-poster-wrap is-placeholder-poster ${className}`}>
        <Y2kPlaceholderGraphic title={title} year={year} />
      </div>
    );
  }

  return (
    <div
      className={`media-poster-wrap ${isCatFallback ? "is-cat-poster" : ""} ${className}`}
    >
      {!isLoaded && <div className="media-poster-skeleton" />}
      <img
        ref={imgRef}
        src={activeSrc}
        alt={`${title} poster`}
        width={300}
        height={450}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "low"}
        className={`media-poster-img ${isLoaded ? "loaded" : ""}`}
        onLoad={handleImageLoad}
        onError={handleImageError}
      />
    </div>
  );
};

// ─── Card ─────────────────────────────────────────────────────────────────────

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  className?: string;
  variant?: "default" | "elevated" | "outlined" | "interactive";
  onClick?: (e?: React.MouseEvent<HTMLDivElement>) => void;
  hover?: boolean;
  glow?: boolean;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  (
    {
      children,
      className = "",
      variant = "default",
      onClick,
      hover = false,
      glow = false,
      style,
      role,
      tabIndex,
      onKeyDown,
      ...props
    },
    ref,
  ) => {
    const isInteractive =
      typeof onClick === "function" || variant === "interactive";

    return (
      <div
        ref={ref}
        className={`ui-card ui-card--${variant} ${hover ? "ui-card--hover" : ""} ${
          glow ? "ui-card--glow" : ""
        } ${isInteractive ? "ui-card--interactive" : ""} ${className}`.trim()}
        role={isInteractive ? role || "button" : role}
        tabIndex={isInteractive ? (tabIndex ?? 0) : tabIndex}
        style={{
          position: "relative",
          overflow: "hidden",
          cursor: isInteractive ? "pointer" : "default",
          padding: "1.25rem",
          ...style,
        }}
        onClick={onClick}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (!isInteractive || event.defaultPrevented) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onClick?.(event as unknown as React.MouseEvent<HTMLDivElement>);
          }
        }}
        {...props}
      >
        {isInteractive && (
          <div
            className="ui-card__shine"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(135deg, rgba(255,255,255,0.05) 0%, transparent 60%)",
              pointerEvents: "none",
              opacity: 0.5,
            }}
          />
        )}
        {children}
      </div>
    );
  },
);

Card.displayName = "Card";

// ─── Input ────────────────────────────────────────────────────────────────────

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  fullWidth?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  ariaLabel?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      className = "",
      style,
      id: providedId,
      fullWidth = true,
      onFocus,
      onBlur,
      inputRef,
      ariaLabel,
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const id = providedId || generatedId;
    const errorId = `${id}-error`;

    const handleRef = useCallback(
      (node: HTMLInputElement | null) => {
        if (typeof ref === "function") {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLInputElement | null>).current =
            node;
        }
        if (typeof inputRef === "function") {
          inputRef(node);
        } else if (inputRef) {
          (
            inputRef as React.MutableRefObject<HTMLInputElement | null>
          ).current = node;
        }
      },
      [ref, inputRef],
    );

    return (
      <div
        className={`ui-input ${fullWidth ? "ui-input--full-width" : ""}`}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: spacing.xs,
          width: fullWidth ? "100%" : "auto",
        }}
      >
        {label && (
          <label
            htmlFor={id}
            style={{
              ...typography.presets.eyebrow,
              color: colors.textSecondary,
              fontSize: typography.fontSize["3xs"],
            }}
          >
            {label}
          </label>
        )}
        <div style={{ position: "relative" }}>
          <input
            ref={handleRef}
            id={id}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            aria-label={ariaLabel || props["aria-label"]}
            className={`ui-input__field ${error ? "ui-input__field--error" : ""} ${className}`.trim()}
            style={{
              width: "100%",
              ...style,
            }}
            onFocus={onFocus}
            onBlur={onBlur}
            {...props}
          />
        </div>
        {error && (
          <span
            id={errorId}
            style={{
              ...typography.presets.caption,
              color: colors.error,
              marginLeft: spacing.xs,
              marginTop: "1px",
            }}
          >
            {error}
          </span>
        )}
      </div>
    );
  },
);

Input.displayName = "Input";

// ─── Textarea ─────────────────────────────────────────────────────────────────

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  fullWidth?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      error,
      fullWidth = true,
      onFocus,
      onBlur,
      style,
      id: providedId,
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const id = providedId || generatedId;
    const errorId = `${id}-error`;
    const [isFocused, setIsFocused] = useState(false);

    const handleFocus = (e: React.FocusEvent<HTMLTextAreaElement>) => {
      setIsFocused(true);
      onFocus?.(e);
    };

    const handleBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
      setIsFocused(false);
      onBlur?.(e);
    };

    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: fullWidth ? "100%" : "auto",
        }}
      >
        {label && (
          <label
            htmlFor={id}
            style={{
              ...typography.presets.eyebrow,
              marginBottom: spacing.xs,
              color: isFocused ? colors.accent : colors.textSecondary,
              fontSize: typography.fontSize["3xs"],
              transition: `color ${motionToken.duration.fast} ${motionToken.easing.ease}`,
            }}
          >
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={id}
          aria-describedby={error ? errorId : undefined}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className="ui-textarea"
          style={{
            width: "100%",
            minHeight: "100px",
            padding: `${spacing.sm} ${spacing.md}`,
            background: isFocused
              ? `linear-gradient(180deg, rgba(255,255,255,0.12) 0%, transparent 42%), ${colors.surface1}`
              : `linear-gradient(180deg, rgba(255,255,255,0.08) 0%, transparent 42%), ${colors.surface0}`,
            color: colors.textPrimary,
            border: `1px solid ${error ? colors.error : isFocused ? colors.accent : colors.borderSubtle}`,
            borderRadius: radius.lg,
            fontSize: typography.fontSize.base,
            fontFamily: typography.fontFamilyValue.body,
            lineHeight: typography.lineHeight.normal,
            outline: "none",
            resize: "vertical",
            transition: `border-color ${motionToken.duration.fast} ${motionToken.easing.ease}, background-color ${motionToken.duration.fast} ${motionToken.easing.ease}, box-shadow ${motionToken.duration.fast} ${motionToken.easing.ease}`,
            boxShadow: isFocused
              ? shadows.buttonActive
              : "inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -8px 14px rgba(0,0,0,0.18)",
            ...style,
          }}
          {...props}
        />
        {error && (
          <span
            id={errorId}
            role="alert"
            style={{
              color: colors.error,
              fontSize: typography.fontSize["3xs"],
              marginTop: spacing.xs,
              fontWeight: typography.fontWeight.medium,
              fontFamily: typography.fontFamilyValue.body,
            }}
          >
            {error}
          </span>
        )}
      </div>
    );
  },
);

Textarea.displayName = "Textarea";

// ─── Button ───────────────────────────────────────────────────────────────────

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
  loadingText?: string;
  children: React.ReactNode;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      isLoading = false,
      loadingText = "Loading...",
      disabled,
      children,
      leftIcon,
      rightIcon,
      fullWidth = false,
      className = "",
      style,
      type = "button",
      onClick,
      ...props
    },
    ref,
  ) => {
    const { playClick } = useAudio();
    const isDisabled = disabled || isLoading;
    const buttonType =
      type === "submit" ? "submit" : type === "reset" ? "reset" : "button";

    return (
      <button
        ref={ref}
        type={buttonType}
        className={`ui-button ui-button--${variant} ui-button--${size} ripple-effect ${
          isDisabled ? "ui-button--disabled" : ""
        } ${fullWidth ? "ui-button--full-width" : ""} ${className}`}
        disabled={isDisabled}
        aria-busy={isLoading}
        onClick={(event) => {
          if (!isDisabled) {
            playClick();
          }
          onClick?.(event);
        }}
        style={{
          ...style,
        }}
        {...props}
      >
        {isLoading ? (
          <>
            <svg
              className="animate-spin"
              style={{ width: "1em", height: "1em" }}
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden
            >
              <circle
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
                opacity="0.25"
              />
              <path
                fill="currentColor"
                opacity="0.75"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            {loadingText ? (
              <span>{loadingText}</span>
            ) : (
              <span className="sr-only">Loading</span>
            )}
          </>
        ) : (
          <>
            {leftIcon && (
              <span className="ui-button__icon ui-button__icon--left">
                {leftIcon}
              </span>
            )}
            <span className="ui-button__content">{children}</span>
            {rightIcon && (
              <span className="ui-button__icon ui-button__icon--right">
                {rightIcon}
              </span>
            )}
          </>
        )}
      </button>
    );
  },
);

Button.displayName = "Button";

// ─── Workspace Sections & Loaders ─────────────────────────────────────────────

export interface WorkspaceFeatureSectionProps {
  id: string;
  ariaLabel: string;
  title?: string;
  variant?: "panel" | "embedded";
  bodyClassName?: string;
  children: ReactNode;
}

export const WorkspaceFeatureSectionLoading: FC<{ label: string }> = ({
  label,
}) => (
  <p className="workspace-feature-loading" aria-live="polite" role="status">
    {label}
  </p>
);

export const WorkspaceFeatureSection: FC<WorkspaceFeatureSectionProps> = ({
  id,
  ariaLabel,
  title,
  variant = "panel",
  bodyClassName,
  children,
}) => (
  <section
    id={id}
    className={`workspace-feature-section${variant === "embedded" ? ` is-embedded` : ""}`}
    aria-label={ariaLabel}
  >
    {title ? (
      <header className="workspace-feature-header">
        <h2 className="workspace-feature-title">{title}</h2>
      </header>
    ) : null}
    <div
      className={["workspace-feature-body", bodyClassName]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  </section>
);

const REEL_APERTURES: ReadonlyArray<readonly [number, number]> = [
  [32, 14],
  [49.1, 26.4],
  [42.6, 46.6],
  [21.4, 46.6],
  [14.9, 26.4],
];

export interface OrbitLoaderProps {
  fullViewport?: boolean;
  kicker?: string;
  label?: string;
}

export function OrbitLoader({
  fullViewport = false,
  kicker = "Feature Presentation",
  label = "Loading movie night",
}: OrbitLoaderProps) {
  const phaseStyle = useMemo(() => {
    const now = Date.now();
    return {
      "--loader-orbit-delay": `${-(now % 5000)}ms`,
      "--loader-reel-delay": `${-(now % 8000)}ms`,
      "--loader-ring-delay": `${-(now % 14000)}ms`,
      "--loader-film-delay": `${-(now % 2400)}ms`,
      "--loader-sweep-delay": `${-(now % 1850)}ms`,
      "--loader-dots-delay": `${-(now % 1500)}ms`,
    } as CSSProperties;
  }, []);

  return (
    <div
      className={`orbit-loader${fullViewport ? " orbit-loader--viewport" : ""}`}
      style={phaseStyle}
      role="status"
      aria-live="polite"
    >
      <div className="orbit-loader__scanlines" aria-hidden="true" />
      {fullViewport ? (
        <div className="orbit-loader__rails" aria-hidden="true">
          <div className="orbit-loader__rail orbit-loader__rail--left" />
          <div className="orbit-loader__rail orbit-loader__rail--right" />
        </div>
      ) : null}

      <div className="orbit-loader__frame">
        <span
          className="orbit-loader__corner orbit-loader__corner--tl"
          aria-hidden="true"
        />
        <span
          className="orbit-loader__corner orbit-loader__corner--tr"
          aria-hidden="true"
        />
        <span
          className="orbit-loader__corner orbit-loader__corner--bl"
          aria-hidden="true"
        />
        <span
          className="orbit-loader__corner orbit-loader__corner--br"
          aria-hidden="true"
        />

        <div className="orbit-loader__scene" aria-hidden="true">
          <div className="orbit-loader__glow" />
          <svg className="orbit-loader__dial" viewBox="0 0 240 240" fill="none">
            <circle
              cx="120"
              cy="120"
              r="112"
              stroke="currentColor"
              strokeWidth="1"
              strokeDasharray="2 10"
            />
            <path
              d="M120 8 A112 112 0 0 1 217 64"
              stroke="#e7bc65"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M120 232 A112 112 0 0 1 23 176"
              stroke="#7dd3fc"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.7"
            />
            <line
              x1="120"
              y1="2"
              x2="120"
              y2="14"
              stroke="#e7bc65"
              strokeWidth="1.5"
            />
            <line
              x1="238"
              y1="120"
              x2="226"
              y2="120"
              stroke="#e7bc65"
              strokeWidth="1.5"
            />
            <line
              x1="120"
              y1="238"
              x2="120"
              y2="226"
              stroke="#e7bc65"
              strokeWidth="1.5"
            />
            <line
              x1="2"
              y1="120"
              x2="14"
              y2="120"
              stroke="#e7bc65"
              strokeWidth="1.5"
            />
          </svg>
          <div className="orbit-loader__track" />
          <div className="orbit-loader__trail" />
          <svg className="orbit-loader__reel" viewBox="0 0 64 64" fill="none">
            <circle
              cx="32"
              cy="32"
              r="29"
              stroke="currentColor"
              strokeWidth="2.5"
            />
            <circle
              cx="32"
              cy="32"
              r="23"
              stroke="currentColor"
              strokeWidth="1"
              opacity="0.4"
            />
            <circle cx="32" cy="32" r="5.5" fill="currentColor" />
            <circle cx="32" cy="32" r="2.2" fill="#070912" />
            {REEL_APERTURES.map(([cx, cy]) => (
              <circle
                key={`${cx}-${cy}`}
                cx={cx}
                cy={cy}
                r="6.2"
                stroke="currentColor"
                strokeWidth="2.4"
              />
            ))}
          </svg>
          <div className="orbit-loader__orbit">
            <div className="orbit-loader__face orbit-loader__face--aaron">
              <img src={USER_PHOTOS.Aaron} alt="" width="56" height="56" />
            </div>
            <div className="orbit-loader__face orbit-loader__face--electra">
              <img src={USER_PHOTOS.Electra} alt="" width="56" height="56" />
            </div>
          </div>
        </div>

        <p className="orbit-loader__kicker" aria-hidden="true">
          {kicker}
        </p>
        <p className="orbit-loader__names" aria-hidden="true">
          Aaron &amp; Electra
        </p>
        <p className="orbit-loader__label">
          {label}
          <span aria-hidden="true" className="orbit-loader__dots">
            ...
          </span>
        </p>
        <div className="orbit-loader__bar" aria-hidden="true">
          <div className="orbit-loader__bar-fill" />
        </div>
      </div>
    </div>
  );
}

const WorkspaceTabLoading: FC<{
  label: string;
  emoji?: ReactNode;
  children?: ReactNode;
}> = ({ label, emoji, children }) => (
  <div className="workspace-tab-loading" role="status" aria-live="polite">
    <span className="workspace-tab-loading__emoji" aria-hidden="true">
      {emoji ?? <Spinner size={18} />}
    </span>
    <span className="workspace-tab-loading__label">{label}</span>
    {children}
  </div>
);

export interface WorkspaceTabFallbackProps {
  tab: MainTab;
}

export const WorkspaceTabFallback: FC<WorkspaceTabFallbackProps> = ({
  tab,
}) => {
  if (tab === "movies") {
    return (
      <OrbitLoader
        fullViewport
        kicker="Feature Presentation"
        label="Loading movie night"
      />
    );
  }
  if (tab === "places") {
    return (
      <OrbitLoader
        fullViewport
        kicker="Shared Atlas"
        label="Mapping your places"
      />
    );
  }

  const { emoji, label } = WORKSPACE_LOADING_COPY[tab];
  return (
    <div className={WORKSPACE_TAB_CONTAINER[tab]} aria-label={`Loading ${tab}`}>
      <WorkspaceTabLoading emoji={emoji} label={label} />
    </div>
  );
};

// ─── Watcher Stack & MediaCardPosterWrap ──────────────────────────────────────

const WATCHER_USER_PHOTOS: Record<string, string[]> = {
  Aaron: [
    USER_PHOTOS.Aaron,
    "/avatars/aaron-avatar-eyes.png",
    "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSa2Qa_ao3GRvb5R5TyT7lET-s_0iqlHUxWMg&s",
    "https://i.pinimg.com/236x/3e/5b/8d/3e5b8d5105f7570eac355fea06998ba0.jpg",
    "https://preview.redd.it/rbdzmbhsxbw11.png?width=315&format=png&auto=webp&s=6282a8216d66d51684af9efc992b8b423463c941",
  ],
  Electra: [
    USER_PHOTOS.Electra,
    "/electra-button.png",
    "/electra-avatar.png",
    "https://i.redd.it/vkmos70wqw641.jpg",
    "https://i.pinimg.com/236x/3e/5b/8d/3e5b8d5105f7570eac355fea06998ba0.jpg",
    "https://preview.redd.it/rbdzmbhsxbw11.png?width=315&format=png&auto=webp&s=6282a8216d66d51684af9efc992b8b423463c941",
  ],
};

const WatcherBadgePhoto: React.FC<{ user: string }> = ({ user }) => {
  const [index, setIndex] = React.useState(0);
  const [hasImageError, setHasImageError] = React.useState(false);
  const sources = WATCHER_USER_PHOTOS[user] ?? [];

  React.useEffect(() => {
    setIndex(0);
    setHasImageError(false);
  }, [user]);

  const handleError = () => {
    if (index < sources.length - 1) {
      setIndex((current) => current + 1);
      return;
    }
    setHasImageError(true);
  };

  if (hasImageError || sources.length === 0 || index >= sources.length) {
    return (
      <span className="watcher-badge__avatar-initial">
        {user.charAt(0).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={sources[index]}
      alt={user}
      width={32}
      height={32}
      className="watcher-badge__avatar-photo"
      onError={handleError}
      draggable={false}
    />
  );
};

interface WatcherBadgeProps {
  user: string;
  size?: "sm" | "md" | "lg";
  variant?: "default" | "text";
  showLabel?: boolean;
  className?: string;
  status?: "watching" | "watched";
}

const WatcherBadge: React.FC<WatcherBadgeProps> = ({
  user,
  size = "md",
  variant = "default",
  showLabel = false,
  className = "",
  status,
}) => {
  const badgeClassName = cn(
    "watcher-badge",
    `watcher-badge--${variant}`,
    `watcher-badge--${size}`,
    `watcher-badge--${user.toLowerCase()}`,
    status && `watcher-badge--status-${status}`,
    className,
  );

  return (
    <div
      className={badgeClassName}
      data-status={status}
      aria-label={status ? `${user}: ${status}` : user}
      title={status ? `${user}: ${status}` : user}
    >
      <div className="watcher-badge__avatar">
        {status && (user === "Aaron" || user === "Electra") ? (
          <WatchStatusArtwork
            user={user}
            status={status === "watched" ? "seen" : "watching"}
            className="watcher-badge__avatar-photo"
          />
        ) : (
          <WatcherBadgePhoto user={user} />
        )}
        {status ? (
          <span
            className={`watcher-badge__status watcher-badge__status--${status}`}
            aria-hidden="true"
          >
            {status === "watched" ? (
              <svg
                viewBox="0 0 12 12"
                width="10"
                height="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="2 6.5 4.8 9.2 10 3" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 12 12"
                width="9"
                height="9"
                fill="currentColor"
              >
                <path d="M3 2L10.2 6L3 10V2Z" />
              </svg>
            )}
          </span>
        ) : null}
      </div>
      {showLabel ? <span className="watcher-badge__label">{user}</span> : null}
    </div>
  );
};

interface MediaCardWatcherStackProps {
  watchers: string[];
  watching?: string[];
  size?: "sm" | "md";
  showLabel?: boolean;
  className?: string;
}

export const MediaCardWatcherStack: React.FC<MediaCardWatcherStackProps> = ({
  watchers,
  watching = [],
  size = "md",
  showLabel = false,
  className = "",
}) => {
  const people = [...new Set([...watchers, ...watching])];
  if (people.length === 0) return null;

  return (
    <div className={`media-card-watchers-stack ${className}`.trim()}>
      {people.map((user) => {
        const status = watching.includes(user) ? "watching" : "watched";
        return (
          <WatcherBadge
            key={user}
            user={user}
            size={size}
            showLabel={showLabel}
            className={`media-card-watcher-badge media-card-watcher-badge--${status}`}
            status={status}
          />
        );
      })}
    </div>
  );
};

export const MediaCardPosterWrap = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>((props, ref) => <div ref={ref} {...props} />);
MediaCardPosterWrap.displayName = "MediaCardPosterWrap";

// ─── CardTilt ─────────────────────────────────────────────────────────────────

interface CardTiltShellProps {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}

export const CardTiltSheen: React.FC = () => (
  <div className="card-tilt-sheen" aria-hidden="true" />
);

export const CardTiltShell: React.FC<CardTiltShellProps> = ({
  children,
  className,
  disabled = false,
}) => {
  const tilt = useCardTilt({ disabled });

  return (
    <div
      ref={tilt.ref}
      className={["card-tilt-wrap", className].filter(Boolean).join(" ")}
      onMouseEnter={tilt.onMouseEnter}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
    >
      {children}
    </div>
  );
};

// ─── Empty States & Sync Banner ───────────────────────────────────────────────

interface CollectionEmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: string;
}

export const CollectionEmptyState: React.FC<CollectionEmptyStateProps> = ({
  padding = spacing["3xl"],
  className = "",
  style,
  children,
  ...props
}) => (
  <div
    className={`collection-empty-state ${className}`.trim()}
    style={{
      gridColumn: "1 / -1",
      textAlign: "center",
      padding,
      color: colors.textTertiary,
      ...typography.presets.bodySm,
      ...style,
    }}
    {...props}
  >
    {children}
  </div>
);

export const SyncBanner: FC<SyncBannerProps> = ({
  isBlocked,
  onRetry,
  label,
}) => {
  if (!shouldShowSyncBanner({ isBlocked, label })) return null;
  const content = getSyncBannerContent({ isBlocked, label });
  return (
    <div
      role={content.tone === "assertive" ? "alert" : "status"}
      aria-live={content.tone}
      className={cn(
        "sync-banner px-4 py-2 text-xs flex items-center justify-between gap-2 border-b",
        isBlocked
          ? "bg-rose-950/60 text-rose-200 border-rose-800/40"
          : "bg-amber-950/60 text-amber-200 border-amber-800/40",
      )}
    >
      <span className="font-mono truncate">
        {content.description || label || content.title}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={() => void onRetry()}
          className="min-h-11 min-w-24 px-4 py-2 rounded text-sm font-semibold bg-white/10 hover:bg-white/20 transition"
        >
          Retry
        </button>
      )}
    </div>
  );
};

export const MoviesEmptyIllustration: React.FC<{ className?: string }> = ({
  className = "",
}) => (
  <svg
    viewBox="0 0 200 200"
    className={`y2k-illustration ${className}`}
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="movieGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#f472b6" />
        <stop offset="50%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
      <linearGradient id="cdGrad" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="rgba(255,255,255,0.1)" />
        <stop offset="50%" stopColor="rgba(255,255,255,0.6)" />
        <stop offset="100%" stopColor="rgba(255,255,255,0.1)" />
      </linearGradient>
      <filter id="glow">
        <feGaussianBlur stdDeviation="4" result="coloredBlur" />
        <feMerge>
          <feMergeNode in="coloredBlur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>

    <g className="y2k-grid" stroke="rgba(56, 189, 248, 0.2)" strokeWidth="1">
      <path d="M 0,150 L 200,150 M 0,165 L 200,165 M 0,185 L 200,185" />
      <path d="M 100,150 L 20,200 M 100,150 L 60,200 M 100,150 L 100,200 M 100,150 L 140,200 M 100,150 L 180,200" />
    </g>

    <path
      className="y2k-sparkle"
      d="M30,50 Q40,50 40,40 Q40,50 50,50 Q40,50 40,60 Q40,50 30,50 Z"
      fill="#f472b6"
      filter="url(#glow)"
    />
    <path
      className="y2k-sparkle"
      d="M160,80 Q165,80 165,75 Q165,80 170,80 Q165,80 165,85 Q165,80 160,80 Z"
      fill="#38bdf8"
      filter="url(#glow)"
      style={{ animationDelay: "0.5s" }}
    />

    <g className="y2k-disc">
      <circle
        cx="100"
        cy="90"
        r="45"
        fill="url(#movieGrad)"
        filter="url(#glow)"
        opacity="0.8"
      />
      <circle
        cx="100"
        cy="90"
        r="45"
        fill="none"
        stroke="url(#cdGrad)"
        strokeWidth="2"
      />
      <circle
        cx="100"
        cy="90"
        r="15"
        fill="#090d16"
        stroke="url(#cdGrad)"
        strokeWidth="2"
      />
      <circle
        cx="100"
        cy="90"
        r="5"
        fill="none"
        stroke="rgba(255,255,255,0.3)"
        strokeWidth="1"
      />
      <path
        d="M 100,45 A 45,45 0 0,1 145,90"
        fill="none"
        stroke="rgba(255,255,255,0.8)"
        strokeWidth="1"
        opacity="0.5"
      />
      <path
        d="M 55,90 A 45,45 0 0,0 100,135"
        fill="none"
        stroke="rgba(255,255,255,0.8)"
        strokeWidth="1"
        opacity="0.5"
      />
    </g>
  </svg>
);

// ─── Viewport Framing & Vignette ──────────────────────────────────────────────

export interface VignetteProps {
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
  className?: string;
}

export const Vignette: React.FC<VignetteProps> = ({
  top = true,
  bottom = true,
  left = false,
  right = false,
  className = "",
}) => {
  return (
    <div
      className={`pointer-events-none fixed inset-0 z-[15] ${className}`.trim()}
    >
      {top ? <div className="vignette-top" aria-hidden="true" /> : null}
      {bottom ? <div className="vignette-bottom" aria-hidden="true" /> : null}
      {left ? <div className="vignette-left" aria-hidden="true" /> : null}
      {right ? <div className="vignette-right" aria-hidden="true" /> : null}
    </div>
  );
};

const FRAME_CORNERS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;

export interface FrameEffectProps {
  children?: React.ReactNode;
  borderWidth?: string;
  color?: string;
  borderRadius?: string;
  zIndex?: number;
  className?: string;
}

export const FrameEffect: React.FC<FrameEffectProps> = ({
  children,
  borderWidth,
  color,
  borderRadius,
  zIndex,
  className = "",
}) => {
  const {
    activeNotch,
    dragState,
    expandedMultiNotchLeader,
    getNotchGroupMeta,
  } = useNotchContext();
  const customStyles: Record<string, string | number> = {};
  if (borderWidth) customStyles["--frame-border-width"] = borderWidth;
  if (color) customStyles["--frame-color"] = color;
  if (borderRadius) customStyles["--frame-border-radius"] = borderRadius;
  if (zIndex !== undefined) customStyles["--z-index-frame"] = zIndex;

  const frameElement = (
    <div
      className={`viewport-frame ${className}`.trim()}
      style={customStyles as React.CSSProperties}
      aria-hidden="true"
      data-testid="viewport-frame"
    >
      {FRAME_CORNERS.map((corner) => (
        <span
          key={corner}
          className={`viewport-frame__corner viewport-frame__corner--${corner}`}
        >
          <span className="viewport-frame__notch" />
        </span>
      ))}
      {NOTCH_REGISTRY.map((entry) => {
        const groupMeta = getNotchGroupMeta(entry.id);
        const pos = groupMeta.position;
        const surfaceEdge = getNotchSurfaceEdge(pos);
        const filletAlign = getNotchFilletAlign(pos);
        const memberStyle = getNotchMemberStyleVars(groupMeta, entry.id);
        const groupActiveMember =
          groupMeta.isMerged &&
          groupMeta.isLeader &&
          activeNotch &&
          groupMeta.members?.includes(activeNotch)
            ? activeNotch
            : null;
        const isMultiExpanded =
          groupMeta.isMerged &&
          groupMeta.isLeader &&
          expandedMultiNotchLeader === entry.id;
        const isOpen =
          activeNotch === entry.id ||
          groupActiveMember !== null ||
          isMultiExpanded;
        const isMergedFollower = groupMeta.isMerged && !groupMeta.isLeader;
        const mergeApproach = dragState?.mergeApproach ?? null;
        const isMorphTarget = Boolean(
          mergeApproach &&
            groupMeta.isLeader &&
            (mergeApproach.target === entry.id ||
              groupMeta.members?.includes(mergeApproach.target)),
        );
        const isMergeTarget = Boolean(
          dragState?.mergeTarget &&
            groupMeta.isLeader &&
            (dragState.mergeTarget === entry.id ||
              groupMeta.members?.includes(dragState.mergeTarget)),
        );
        const frameStyle: Record<string, string> | undefined = isMorphTarget &&
          dragState && mergeApproach
          ? {
              ...(memberStyle ?? {}),
              "--notch-morph-progress": String(mergeApproach.closeness),
              "--notch-incoming-w": getNotchSlotRestWidthExpr(dragState.notch),
            }
          : memberStyle;
        return (
          <span
            key={entry.id}
            className="dyn-notch dyn-notch--frame"
            data-notch={entry.id}
            data-notch-slot={entry.id}
            data-notch-edge={pos.edge}
            data-notch-align={pos.align}
            data-notch-surface={surfaceEdge}
            data-notch-fillet-align={filletAlign}
            data-notch-free={pos.free ? "true" : undefined}
            data-notch-merged={groupMeta.isMerged ? "true" : undefined}
            data-notch-merged-leader={
              groupMeta.isMerged && groupMeta.isLeader ? "true" : undefined
            }
            data-notch-merged-hidden={isMergedFollower ? "true" : undefined}
            data-group-active={groupActiveMember ?? undefined}
            data-multi-notch-expanded={isMultiExpanded ? "true" : undefined}
            data-group-has-profiles={
              groupMeta.isMerged &&
              groupMeta.isLeader &&
              groupMeta.members?.includes("profiles")
                ? "true"
                : undefined
            }
            data-merge-morphing={isMorphTarget ? "true" : undefined}
            data-merge-side={
              isMorphTarget && mergeApproach ? mergeApproach.side : undefined
            }
            data-merge-target={isMergeTarget ? "true" : undefined}
            data-notch-open={isOpen ? "true" : "false"}
            data-repositioning={
              dragState?.notch === entry.id ? "true" : undefined
            }
            style={frameStyle as React.CSSProperties | undefined}
            aria-hidden="true"
          />
        );
      })}
    </div>
  );

  if (!children) {
    return frameElement;
  }

  return (
    <div className="frame-effect-root">
      <div className="frame-effect-content">{children}</div>
      {frameElement}
    </div>
  );
};

export const ViewportFrame = FrameEffect;
