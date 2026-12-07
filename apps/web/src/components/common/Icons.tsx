import React from "react";

interface IconProps {
  className?: string;
  style?: React.CSSProperties;
  size?: number | string;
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
  children: React.ReactNode;
}

const StrokeIcon: React.FC<StrokeIconProps> = ({
  className = "",
  style,
  size,
  children,
}) => (
  <svg
    className={className}
    style={getIconStyles(size, style)}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    xmlns="http://www.w3.org/2000/svg"
  >
    {children}
  </svg>
);

const path = (d: string) => (
  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
);

export const CheckIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>{path("M5 13l4 4L19 7")}</StrokeIcon>
);

export const TrashIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>
    {path(
      "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16",
    )}
  </StrokeIcon>
);

export const EditIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>
    {path(
      "M16.862 4.487a2.1 2.1 0 113.03 2.91L9.65 18.001l-4.15 1.12 1.267-4.018L16.862 4.487z",
    )}
    {path("M15.5 5.75l2.75 2.75")}
  </StrokeIcon>
);

export const PlusIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>{path("M12 6v6m0 0v6m0-6h6m-6 0H6")}</StrokeIcon>
);

export const CrossIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>{path("M6 18L18 6M6 6l12 12")}</StrokeIcon>
);

export const StarIcon: React.FC<IconProps & { fill?: boolean }> = ({
  fill = false,
  ...props
}) => (
  <svg
    {...props}
    style={getIconStyles(props.size, props.style)}
    viewBox="0 0 24 24"
    fill={fill ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={2}
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
    />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = (props) => (
  <svg
    {...props}
    style={getIconStyles(props.size, props.style)}
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M8 5v14l11-7z" />
  </svg>
);

export const Spinner: React.FC<IconProps> = ({
  className = "w-6 h-6",
  style,
  size,
}) => (
  <svg
    className={`animate-spin ${className}`}
    style={getIconStyles(size, style)}
    fill="none"
    viewBox="0 0 24 24"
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

export const FilmIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>
    <rect
      x="2"
      y="2"
      width="20"
      height="20"
      rx="2.18"
      stroke="currentColor"
      strokeWidth={2}
    />
    {path("M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5")}
  </StrokeIcon>
);

export const TvIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>
    <rect
      x="2"
      y="7"
      width="20"
      height="15"
      rx="2"
      stroke="currentColor"
      strokeWidth={2}
    />
    {path("M17 2l-5 5-5-5")}
  </StrokeIcon>
);

export const SparklesIcon: React.FC<IconProps> = (props) => (
  <StrokeIcon {...props}>
    {path(
      "M12 2v4M12 18v4M2 12h4M18 12h4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83",
    )}
  </StrokeIcon>
);
