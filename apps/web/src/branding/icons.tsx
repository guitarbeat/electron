import React from "react";
import {
  PIXEL_NOTCH_ICONS,
  WATCH_STATUS_ARTWORK,
  type PixelNotchIconName,
  type WatchArtworkStatus,
} from "./assets.js";

export interface IconProps {
  className?: string;
  style?: React.CSSProperties;
  size?: number | string;
  strokeWidth?: number;
  "aria-hidden"?: boolean;
}

const getIconStyles = (
  size?: number | string,
  style?: React.CSSProperties,
): React.CSSProperties => {
  if (!size) {
    const nextStyle = { ...(style || {}) };
    const hasWidth = nextStyle.width !== undefined;
    const hasHeight = nextStyle.height !== undefined;

    if (!hasWidth && !hasHeight) {
      nextStyle.width = "1.25rem";
      nextStyle.height = "1.25rem";
      return nextStyle;
    }

    if (hasWidth && !hasHeight) {
      nextStyle.height = nextStyle.width;
      return nextStyle;
    }

    if (!hasWidth && hasHeight) {
      nextStyle.width = nextStyle.height;
      return nextStyle;
    }

    return nextStyle;
  }

  const sizePx = typeof size === "number" ? `${size}px` : size;
  return { width: sizePx, height: sizePx, ...style };
};

interface StrokeIconProps extends IconProps {
  viewBox?: string;
  children: React.ReactNode;
}

const StrokeIcon: React.FC<StrokeIconProps> = ({
  className = "",
  style,
  size,
  viewBox = "0 0 24 24",
  "aria-hidden": ariaHidden = true,
  children,
}) => (
  <svg
    className={className}
    style={getIconStyles(size, style)}
    fill="none"
    stroke="currentColor"
    viewBox={viewBox}
    aria-hidden={ariaHidden}
    xmlns="http://www.w3.org/2000/svg"
  >
    {children}
  </svg>
);

const strokePath = (d: string, strokeWidth = 2) => (
  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={strokeWidth} d={d} />
);

// ─── Core UI Vector Icons ────────────────────────────────────────────────────

export const CheckIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>{strokePath("M5 13l4 4L19 7", strokeWidth)}</StrokeIcon>
);

export const TrashIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>
    {strokePath(
      "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16",
      strokeWidth,
    )}
  </StrokeIcon>
);

export const EditIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>
    {strokePath(
      "M16.862 4.487a2.1 2.1 0 113.03 2.91L9.65 18.001l-4.15 1.12 1.267-4.018L16.862 4.487z",
      strokeWidth,
    )}
    {strokePath("M15.5 5.75l2.75 2.75", strokeWidth)}
  </StrokeIcon>
);

export const PlusIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>{strokePath("M12 6v6m0 0v6m0-6h6m-6 0H6", strokeWidth)}</StrokeIcon>
);

export const CrossIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>{strokePath("M6 18L18 6M6 6l12 12", strokeWidth)}</StrokeIcon>
);

export const StarIcon: React.FC<IconProps & { fill?: boolean }> = ({
  fill = false,
  size,
  style,
  className = "",
  strokeWidth = 2,
  "aria-hidden": ariaHidden = true,
}) => (
  <svg
    className={className}
    style={getIconStyles(size, style)}
    viewBox="0 0 24 24"
    fill={fill ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={strokeWidth}
    aria-hidden={ariaHidden}
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
    />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = ({
  size,
  style,
  className = "",
  "aria-hidden": ariaHidden = true,
}) => (
  <svg
    className={className}
    style={getIconStyles(size, style)}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden={ariaHidden}
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M8 5v14l11-7z" />
  </svg>
);

export const Spinner: React.FC<IconProps> = ({
  className = "w-6 h-6",
  style,
  size,
  "aria-hidden": ariaHidden = true,
}) => (
  <svg
    className={`animate-spin ${className}`.trim()}
    style={getIconStyles(size, style)}
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden={ariaHidden}
    xmlns="http://www.w3.org/2000/svg"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

export const FilmIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>
    <rect
      x="2"
      y="2"
      width="20"
      height="20"
      rx="2.18"
      stroke="currentColor"
      strokeWidth={strokeWidth}
    />
    {strokePath("M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5", strokeWidth)}
  </StrokeIcon>
);

export const TvIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>
    <rect
      x="2"
      y="7"
      width="20"
      height="15"
      rx="2"
      stroke="currentColor"
      strokeWidth={strokeWidth}
    />
    {strokePath("M17 2l-5 5-5-5", strokeWidth)}
  </StrokeIcon>
);

export const SparklesIcon: React.FC<IconProps> = ({ strokeWidth = 2, ...props }) => (
  <StrokeIcon {...props}>
    {strokePath(
      "M12 2v4M12 18v4M2 12h4M18 12h4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83",
      strokeWidth,
    )}
  </StrokeIcon>
);

// ─── Consolidated UI Control & Status Glyphs ─────────────────────────────────

export const LockIcon: React.FC<IconProps> = ({
  size = 14,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <rect
      x="5"
      y="11"
      width="14"
      height="10"
      rx="2"
      stroke="currentColor"
      strokeWidth={strokeWidth}
    />
    <path
      d="M8 11V7a4 4 0 018 0v4"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    />
  </StrokeIcon>
);

export const LogoutIcon: React.FC<IconProps> = ({
  size = 15,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <path
      d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <polyline
      points="16,17 21,12 16,7"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <line
      x1="21"
      y1="12"
      x2="9"
      y2="12"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </StrokeIcon>
);

export const AlertCircleIcon: React.FC<IconProps> = ({
  size = 14,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <circle cx="12" cy="12" r="9.5" strokeWidth={strokeWidth} />
    <line x1="12" y1="7.5" x2="12" y2="13" strokeWidth={strokeWidth} strokeLinecap="round" />
    <circle cx="12" cy="16.75" r="0.95" fill="currentColor" stroke="none" />
  </StrokeIcon>
);

export const InfoCircleIcon: React.FC<IconProps> = ({
  size = 14,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <circle cx="12" cy="12" r="9.5" strokeWidth={strokeWidth} />
    <line x1="12" y1="11" x2="12" y2="16.5" strokeWidth={strokeWidth} strokeLinecap="round" />
    <circle cx="12" cy="7.5" r="0.95" fill="currentColor" stroke="none" />
  </StrokeIcon>
);

export const BackspaceIcon: React.FC<IconProps> = ({
  size = 20,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <path
      d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <line x1="18" y1="9" x2="12" y2="15" strokeWidth={strokeWidth} strokeLinecap="round" />
    <line x1="12" y1="9" x2="18" y2="15" strokeWidth={strokeWidth} strokeLinecap="round" />
  </StrokeIcon>
);

export const UsersGroupIcon: React.FC<IconProps> = ({
  size = 16,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <path
      d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="9" cy="7" r="4" strokeWidth={strokeWidth} />
    <path
      d="M22 21v-2a4 4 0 0 0-3-3.87"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M16 3.13a4 4 0 0 1 0 7.75"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </StrokeIcon>
);

export const SendPlaneIcon: React.FC<IconProps> = ({
  size = 20,
  strokeWidth = 2,
  ...props
}) => (
  <StrokeIcon size={size} {...props}>
    <path
      d="M22 2L11 13M22 2L15 22L11 13M22 2L2 9L11 13"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </StrokeIcon>
);

// ─── Brand & Feature Vector Symbols ──────────────────────────────────────────

export const StremioIcon: React.FC<{ className?: string; size?: number }> = ({
  className = "",
  size = 18,
}) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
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

export const YoutubeIcon: React.FC<{ className?: string; size?: number }> = ({
  className = "",
  size = 18,
}) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="currentColor"
    className={`stremio-icon ${className}`.trim()}
    aria-hidden="true"
  >
    <path d="M21.582,6.186c-0.23-0.86-0.908-1.538-1.768-1.768C18.254,4,12,4,12,4S5.746,4,4.186,4.418c-0.86,0.23-1.538,0.908-1.768,1.768 C2,7.746,2,12,2,12s0,4.254,0.418,5.814c0.23,0.86,0.908,1.538,1.768,1.768C5.746,20,12,20,12,20s6.254,0,7.814-0.418 c0.86-0.23,1.538-0.908,1.768-1.768C22,16.254,22,12,22,12S22,7.746,21.582,6.186z M10,15.464V8.536L16,12L10,15.464z" />
  </svg>
);

export const SpinWheelArtIcon: React.FC<{ className?: string; size?: number }> = ({
  className,
  size = 40,
}) => (
  <svg
    viewBox="0 0 48 48"
    width={size}
    height={size}
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    <rect width="48" height="48" rx="10" fill="#171226" />
    <circle cx="24" cy="25.5" r="17.5" fill="#1e1633" stroke="#f5c451" strokeWidth="2.4" />
    <path d="M24 25.5 L24 9.5 A16 16 0 0 1 35.3 14.2 Z" fill="#ec4899" />
    <path d="M24 25.5 L35.3 14.2 A16 16 0 0 1 40 25.5 Z" fill="#8b5cf6" />
    <path d="M24 25.5 L40 25.5 A16 16 0 0 1 35.3 36.8 Z" fill="#0ea5e9" />
    <path d="M24 25.5 L35.3 36.8 A16 16 0 0 1 24 41.5 Z" fill="#f43f5e" />
    <path d="M24 25.5 L24 41.5 A16 16 0 0 1 12.7 36.8 Z" fill="#f59e0b" />
    <path d="M24 25.5 L12.7 36.8 A16 16 0 0 1 8 25.5 Z" fill="#10b981" />
    <path d="M24 25.5 L8 25.5 A16 16 0 0 1 12.7 14.2 Z" fill="#6366f1" />
    <path d="M24 25.5 L12.7 14.2 A16 16 0 0 1 24 9.5 Z" fill="#fb7185" />
    <g stroke="#fff8e1" strokeWidth="1" strokeOpacity="0.65">
      <line x1="24" y1="9.5" x2="24" y2="41.5" />
      <line x1="8" y1="25.5" x2="40" y2="25.5" />
      <line x1="12.7" y1="14.2" x2="35.3" y2="36.8" />
      <line x1="35.3" y1="14.2" x2="12.7" y2="36.8" />
    </g>
    <circle cx="24" cy="25.5" r="5.2" fill="#171226" stroke="#f5c451" strokeWidth="1.8" />
    <circle cx="24" cy="25.5" r="2.2" fill="#fef08a" />
    <polygon
      points="24,13.5 19.6,5.5 28.4,5.5"
      fill="#fef08a"
      stroke="#92400e"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);

export const OrbitNotchEarIcon: React.FC<{
  side: "left" | "right";
  className?: string;
}> = ({ side, className }) => (
  <svg
    className={className}
    viewBox="0 0 20 18"
    width="20"
    height="18"
    aria-hidden="true"
  >
    <path
      d={
        side === "left"
          ? "M20 0H0C9.94 0 18 8.06 18 18H20V0Z"
          : "M0 0H20C10.06 0 2 8.06 2 18H0V0Z"
      }
      fill="currentColor"
    />
  </svg>
);

// ─── Raster Pixel Notch Icons & Duo Watch-Status Artwork ─────────────────────

export interface PixelNotchIconProps {
  name: PixelNotchIconName;
  className?: string;
}

export const PixelNotchIcon: React.FC<PixelNotchIconProps> = ({
  name,
  className,
}) => (
  <img
    className={className}
    src={PIXEL_NOTCH_ICONS[name]}
    alt=""
    aria-hidden="true"
    width={512}
    height={512}
    draggable={false}
    decoding="async"
  />
);

export function WatchStatusArtwork({
  status,
  className,
  user,
}: {
  status: WatchArtworkStatus;
  className?: string;
  user?: "Aaron" | "Electra";
}) {
  const artwork = WATCH_STATUS_ARTWORK[status];
  const resolvedViewBox =
    user === "Aaron"
      ? artwork.aaronViewBox
      : user === "Electra"
        ? artwork.electraViewBox
        : artwork.viewBox;

  return (
    <svg
      className={className}
      viewBox={resolvedViewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <image
        href={artwork.src}
        width={artwork.width}
        height={artwork.height}
      />
    </svg>
  );
}
