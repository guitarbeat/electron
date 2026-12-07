import React, { useEffect, useState } from "react";
import { Button, Card, MediaCardPosterWrap } from "./Primitives";
import { CheckIcon, CrossIcon, Spinner } from "@/common/Icons";
import { useViewport } from "@/app/providers/ViewportProvider";
import { colors, spacing, typography } from "@/theme/tokens";
import { getStremioUrls, type StremioMediaObject } from "@/utils";
import { fetchOmdbMetadataCached } from "@/services/metadata";
import { normalizeImdbId, toStremioType } from "@/utils/browser";

// ─── CardActionRail & CardActionButton ────────────────────────────────────────

interface CardActionRailProps {
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  cluster?: React.ReactNode;
  className?: string;
  variant?: "glass" | "default" | "external";
}

const CardActionRail: React.FC<CardActionRailProps> = ({
  primary,
  secondary,
  cluster,
  className = "",
  variant = "glass",
}) => {
  if (variant === "external") {
    return (
      <div className={`workspace-card-rail-external ${className}`.trim()}>
        <div className="workspace-card-rail-external__primary">{primary}</div>
        <div className="workspace-card-rail-external__secondary">
          {secondary}
        </div>
        <div className="workspace-card-rail-external__secondary">{cluster}</div>
      </div>
    );
  }

  if (variant === "default") {
    return (
      <div className={`workspace-card-actions ${className}`.trim()}>
        {primary && (
          <div className="workspace-card-actions__row workspace-card-actions__row--primary">
            {primary}
          </div>
        )}
        {(secondary || cluster) && (
          <div className="workspace-card-actions__row workspace-card-actions__row--secondary">
            {secondary}
            {cluster && (
              <div className="workspace-card-actions__cluster">{cluster}</div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`workspace-card-rail workspace-card-rail--glass ${className}`.trim()}
    >
      <div className="workspace-card-rail__inner">
        <div className="workspace-card-rail__side">{secondary}</div>
        <div className="workspace-card-rail__center">{primary}</div>
        <div className="workspace-card-rail__side">{cluster}</div>
      </div>
    </div>
  );
};

export interface CardActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "glass" | "outline";
  size?: "sm" | "md" | "lg";
  isCompact?: boolean;
  isExpansive?: boolean;
  isCircle?: boolean;
  leftIcon?: React.ReactNode;
  children?: React.ReactNode;
}

export const CardActionButton: React.FC<CardActionButtonProps> = ({
  variant = "secondary",
  size = "md",
  isCompact = false,
  isExpansive = false,
  isCircle = false,
  leftIcon,
  className = "",
  children,
  ...props
}) => {
  const classes = [
    "workspace-card-action",
    `workspace-card-action--${variant}`,
    `workspace-card-action--size-${size}`,
    isCompact && "workspace-card-action--compact",
    isExpansive && "workspace-card-action--expansive",
    isCircle && "workspace-card-action--circle",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button type="button" className={classes} {...props}>
      {leftIcon}
      {children && (
        <span className="workspace-card-action__text">{children}</span>
      )}
    </button>
  );
};

// ─── SuggestionCardBase ───────────────────────────────────────────────────────

export interface SuggestionCardBaseProps {
  suggestedBy: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  media?: React.ReactNode;
  onAccept: () => void;
  onReject: () => void;
  canRespond?: boolean;
  disableActions?: boolean;
  isProcessing?: boolean;
  details?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  year?: string;
  imdbRating?: string;
}

const SuggestionCardProcessingOverlay: React.FC = () => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      background: "rgba(0,0,0,0.4)",
      backdropFilter: "blur(2px)",
      zIndex: 10,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <Spinner size={32} style={{ color: colors.accent }} />
  </div>
);

export const SuggestionCardBase: React.FC<SuggestionCardBaseProps> = ({
  suggestedBy,
  title,
  subtitle,
  icon,
  media,
  onAccept,
  onReject,
  canRespond = true,
  disableActions = false,
  isProcessing = false,
  details,
  className = "",
  style,
  year: _year,
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const actionsDisabled = isProcessing || disableActions || !canRespond;

  if (media) {
    return (
      <div
        className="movie-item-container suggestion-item-container"
        data-tv-expanded={showDetails || undefined}
      >
        <Card
          variant="default"
          className={`suggestion-item-card suggestion-item-card--media chroma-card ${className}`.trim()}
          style={{
            padding: 0,
            display: "flex",
            flexDirection: "column",
            position: "relative",
            overflow: "hidden",
            ...style,
          }}
        >
          <MediaCardPosterWrap className="movie-item-poster-wrap">
            {media}
            <button
              type="button"
              className="movie-item-details-hit-area"
              onClick={() => setShowDetails((value) => !value)}
              aria-expanded={showDetails}
              aria-label={`View details for "${title}"`}
            />
            {showDetails ? (
              <div className="suggestion-poster-details">
                <strong>{title}</strong>
                <span>Suggested by {suggestedBy}</span>
                {subtitle ? <p>{subtitle}</p> : null}
                {details}
              </div>
            ) : null}
            <CardActionRail
              variant="glass"
              primary={
                <CardActionButton
                  isCircle
                  variant="primary"
                  onClick={onAccept}
                  disabled={actionsDisabled}
                  leftIcon={<CheckIcon />}
                  aria-label="Accept suggestion"
                  title="Accept suggestion"
                />
              }
              cluster={
                <CardActionButton
                  isCircle
                  variant="glass"
                  onClick={onReject}
                  disabled={actionsDisabled}
                  leftIcon={<CrossIcon />}
                  aria-label="Reject suggestion"
                  title="Reject suggestion"
                />
              }
            />
          </MediaCardPosterWrap>

          {isProcessing ? <SuggestionCardProcessingOverlay /> : null}
        </Card>
      </div>
    );
  }

  return (
    <Card
      variant="default"
      className={`suggestion-item-card chroma-card ${className}`.trim()}
      style={{
        padding: spacing.md,
        display: "flex",
        flexDirection: "column",
        gap: spacing.sm,
        position: "relative",
        overflow: "hidden",
        ...style,
      }}
    >
      <div
        style={{ display: "flex", flexDirection: "column", gap: spacing.xs }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
          }}
        >
          <div
            className="suggestion-item-card__eyebrow"
            style={{
              ...typography.presets.eyebrow,
              color: colors.accent,
              opacity: 0.8,
            }}
          >
            Suggestion from {suggestedBy}
          </div>
          {icon ? <span style={{ fontSize: "1.2rem" }}>{icon}</span> : null}
        </div>
        <h3
          style={{
            margin: 0,
            ...typography.presets.bodySm,
            fontWeight: typography.fontWeight.semibold,
            color: colors.textPrimary,
          }}
        >
          {title}
        </h3>
        {subtitle ? (
          <p
            style={{
              margin: 0,
              ...typography.presets.caption,
              color: colors.textSecondary,
              fontStyle: "italic",
              lineHeight: 1.4,
              marginTop: spacing.xs,
            }}
          >
            &quot;{subtitle}&quot;
          </p>
        ) : null}
        {details}
      </div>

      <div
        style={{
          display: "flex",
          gap: spacing.xs,
          marginTop: "auto",
          paddingTop: spacing.xs,
        }}
      >
        <Button
          variant="secondary"
          size="sm"
          onClick={onAccept}
          isLoading={isProcessing}
          disabled={actionsDisabled}
          className="suggestion-item-card__button is-accept"
          aria-label="Accept suggestion"
          style={{ padding: 0 }}
        >
          <CheckIcon style={{ width: 16, height: 16 }} />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onReject}
          disabled={actionsDisabled}
          className="suggestion-item-card__button is-reject"
          aria-label="Reject suggestion"
          style={{ padding: 0 }}
        >
          <CrossIcon style={{ width: 16, height: 16 }} />
        </Button>
      </div>

      {!canRespond ? (
        <p
          className="suggestion-item-card__profile-hint"
          style={{
            margin: 0,
            ...typography.presets.caption,
            color: colors.textSecondary,
            textAlign: "center",
            marginTop: spacing.xs,
          }}
        >
          Pick a profile to review suggestions.
        </p>
      ) : null}

      {isProcessing ? <SuggestionCardProcessingOverlay /> : null}
    </Card>
  );
};

// ─── External Watch Buttons (Stremio & YouTube) ───────────────────────────────

interface StremioButtonProps {
  movie: string | StremioMediaObject;
  variant?: "pill" | "icon" | "full" | "logo";
  className?: string;
}

const StremioIcon: React.FC<{ className?: string }> = ({ className = "" }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    className={`stremio-icon ${className}`.trim()}
    aria-hidden="true"
  >
    <path
      d="M12 1.8c.52 0 1.02.2 1.4.58l8.22 8.22a1.98 1.98 0 0 1 0 2.8l-8.22 8.22a1.98 1.98 0 0 1-2.8 0L2.38 13.4a1.98 1.98 0 0 1 0-2.8l8.22-8.22c.38-.38.88-.58 1.4-.58Z"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.7"
    />
    <path
      d="M9.6 8.05c0-.58.63-.94 1.13-.65l6.15 3.95c.45.29.45.95 0 1.24l-6.15 3.95c-.5.29-1.13-.07-1.13-.65V8.05Z"
      fill="currentColor"
    />
  </svg>
);

export const StremioButton: React.FC<StremioButtonProps> = ({
  movie,
  variant = "pill",
  className = "",
}) => {
  const { isTv } = useViewport();
  const known =
    typeof movie === "string"
      ? null
      : normalizeImdbId(movie.imdbID ?? movie.imdbId);
  const lookupTitle = typeof movie === "string" ? "" : movie.title;
  const lookupType =
    typeof movie === "string"
      ? "movie"
      : toStremioType(movie.mediaType || movie.type, movie.category);
  const [resolvedImdbId, setResolvedImdbId] = useState<string | null>(null);

  useEffect(() => {
    if ((variant !== "full" && variant !== "logo") || known || !lookupTitle) {
      return;
    }
    let cancelled = false;
    fetchOmdbMetadataCached(lookupTitle, lookupType)
      .then((metadata) => {
        if (!cancelled) setResolvedImdbId(normalizeImdbId(metadata?.imdbID));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [variant, known, lookupTitle, lookupType]);

  const urls =
    typeof movie === "string"
      ? getStremioUrls(movie, "movie", undefined, { isTv })
      : getStremioUrls(
          { ...movie, imdbID: known ?? resolvedImdbId ?? undefined },
          "movie",
          undefined,
          { isTv },
        );
  const action = urls.hasDirectImdbMatch ? "Open" : "Search";

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.stopPropagation();
  };

  const movieTitle = typeof movie === "string" ? movie : movie.title;

  if (variant === "icon" || variant === "logo") {
    const variantClass =
      variant === "logo" ? "stremio-btn-logo" : "stremio-btn-icon";
    return (
      <a
        href={urls.appUrl}
        onClick={handleClick}
        className={`stremio-btn ${variantClass} ${className}`.trim()}
        title={`${action} "${movieTitle}" in Stremio`}
        aria-label={`${action} "${movieTitle}" in Stremio`}
        tabIndex={0}
      >
        <StremioIcon />
      </a>
    );
  }

  const variantClass =
    variant === "full" ? "stremio-btn-full" : "stremio-btn-pill";

  return (
    <a
      href={urls.appUrl}
      onClick={handleClick}
      className={`stremio-btn ${variantClass} ${className}`.trim()}
      title={`${action} "${movieTitle}" in Stremio`}
      aria-label={`${action} "${movieTitle}" in Stremio`}
      tabIndex={0}
    >
      <StremioIcon />
      <span className="stremio-btn__label">
        {variant === "full" ? "Watch on Stremio" : "Stremio"}
      </span>
    </a>
  );
};

const YoutubeIcon: React.FC<{ className?: string }> = ({ className = "" }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="currentColor"
    className={`stremio-icon ${className}`.trim()}
    aria-hidden="true"
  >
    <path d="M21.582,6.186c-0.23-0.86-0.908-1.538-1.768-1.768C18.254,4,12,4,12,4S5.746,4,4.186,4.418c-0.86,0.23-1.538,0.908-1.768,1.768 C2,7.746,2,12,2,12s0,4.254,0.418,5.814c0.23,0.86,0.908,1.538,1.768,1.768C5.746,20,12,20,12,20s6.254,0,7.814-0.418 c0.86-0.23,1.538-0.908,1.768-1.768C22,16.254,22,12,22,12S22,7.746,21.582,6.186z M10,15.464V8.536L16,12L10,15.464z" />
  </svg>
);

export const YoutubeButton: React.FC<{
  url: string;
  movieTitle: string;
  variant?: "pill" | "icon" | "full" | "logo";
  className?: string;
}> = ({ url, movieTitle, variant = "pill", className = "" }) => {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.stopPropagation();
  };

  if (variant === "icon" || variant === "logo") {
    const variantClass =
      variant === "logo" ? "stremio-btn-logo" : "stremio-btn-icon";
    return (
      <a
        href={url}
        onClick={handleClick}
        target="_blank"
        rel="noopener noreferrer"
        className={`stremio-btn ${variantClass} ${className}`.trim()}
        style={{ background: "#FF0000" }}
        title={`Open "${movieTitle}" on YouTube`}
        aria-label={`Open "${movieTitle}" on YouTube`}
        tabIndex={0}
      >
        <YoutubeIcon />
      </a>
    );
  }

  const variantClass =
    variant === "full" ? "stremio-btn-full" : "stremio-btn-pill";

  return (
    <a
      href={url}
      onClick={handleClick}
      target="_blank"
      rel="noopener noreferrer"
      className={`stremio-btn ${variantClass} ${className}`.trim()}
      style={{
        background: "#FF0000",
        border: variant === "full" ? "1px solid #FF0000" : "none",
      }}
      title={`Open "${movieTitle}" on YouTube`}
      tabIndex={0}
    >
      <YoutubeIcon />
      <span className="stremio-btn__label">
        {variant === "full" ? "Watch on YouTube" : "YouTube"}
      </span>
    </a>
  );
};
