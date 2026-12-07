import React, {
  useState,
  forwardRef,
  type ReactNode,
  type HTMLAttributes,
} from "react";
import { cn } from "@/utils/browser";
import { resolvePosterUrl } from "@/utils/media";

// ── Actions & Autocomplete Subcomponents ────────────────────────────────────

export const WorkspaceSearchActions: React.FC<{
  children: ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div className={cn("flex items-center gap-1.5", className)}>
    {children}
  </div>
);

export interface WorkspaceAutocompletePanelProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "aria-label"
> {
  isOpen?: boolean;
  ariaLabel?: string;
  "aria-label"?: string;
}

export const WorkspaceAutocompletePanel = forwardRef<
  HTMLDivElement,
  WorkspaceAutocompletePanelProps
>(
  (
    {
      isOpen = true,
      ariaLabel,
      className,
      children,
      "aria-label": ariaLabelProp,
      ...rest
    },
    ref,
  ) => {
    if (!isOpen) return null;
    return (
      <div
        ref={ref}
        role="listbox"
        aria-label={ariaLabel || ariaLabelProp}
        className={cn(
          "absolute top-[calc(100%+0.5rem)] left-0 w-full bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.6)] overflow-hidden z-[100] transition-all duration-200 ease-out origin-top",
          className,
        )}
        style={{
          animation: "searchOptionIn 200ms cubic-bezier(0.16, 1, 0.3, 1) both",
        }}
        {...rest}
      >
        <div className="max-h-[28rem] overflow-y-auto overscroll-contain flex flex-col p-1.5 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
          {children}
        </div>
      </div>
    );
  },
);
WorkspaceAutocompletePanel.displayName = "WorkspaceAutocompletePanel";

export const WorkspaceAutocompleteLoading: React.FC = () => (
  <div
    className="workspace-search__loading-stage p-3 flex flex-col gap-2"
    role="status"
    aria-label="Searching catalog..."
  >
    <div className="flex items-center justify-between px-2 py-1 text-xs text-slate-400 font-medium border-b border-slate-700/40">
      <span className="flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-ping" />
        <span className="tracking-wide uppercase text-[0.7rem] text-indigo-300/90 font-mono">
          SCANNING CATALOG...
        </span>
      </span>
      <span className="text-[0.65rem] text-slate-400 font-mono">LIVE SYNC</span>
    </div>
    {[1, 2, 3].map((item) => (
      <div
        key={item}
        className="workspace-search__skeleton-row flex items-center gap-3 p-2 rounded-lg bg-slate-800/40 border border-slate-700/30 overflow-hidden relative"
      >
        <div className="w-10 h-14 rounded-md bg-slate-700/60 shrink-0 relative overflow-hidden workspace-search__shimmer-block" />
        <div className="flex-1 flex flex-col gap-2 min-w-0">
          <div className="h-4 w-3/4 rounded bg-slate-700/60 relative overflow-hidden workspace-search__shimmer-block" />
          <div className="h-3 w-1/2 rounded bg-slate-700/40 relative overflow-hidden workspace-search__shimmer-block" />
        </div>
      </div>
    ))}
  </div>
);

export interface WorkspaceAutocompleteStatusProps {
  children: React.ReactNode;
  role?: "status" | "alert";
}

export const WorkspaceAutocompleteStatus: React.FC<
  WorkspaceAutocompleteStatusProps
> = ({ children, role = "status" }) => (
  <div
    className={cn(
      "p-4 text-center text-sm text-slate-400 transition-opacity duration-150",
      role === "alert" && "is-error",
    )}
    role={role}
  >
    {role === "alert" && (
      <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 mr-2 inline-block" aria-hidden="true" />
    )}
    <span>{children}</span>
  </div>
);

export interface WorkspaceAutocompleteOptionProps {
  id: string;
  isActive: boolean;
  onSelect: () => void;
  onHover?: () => void;
  actionLabel?: string;
  children: React.ReactNode;
}

export const WorkspaceAutocompleteOption: React.FC<
  WorkspaceAutocompleteOptionProps
> = ({ id, isActive, onSelect, onHover, actionLabel, children }) => (
  <button
    id={id}
    type="button"
    role="option"
    aria-selected={isActive}
    className={cn(
      "w-full flex items-center gap-3 p-2 rounded-lg text-left cursor-pointer transition-all duration-150 select-none",
      isActive
        ? "bg-slate-800/90 shadow-sm border border-indigo-500/30 translate-x-0.5 text-white"
        : "hover:bg-slate-800/50 border border-transparent text-slate-200",
    )}
    style={{
      animation: "searchOptionIn 180ms cubic-bezier(0.16, 1, 0.3, 1) both",
    }}
    onPointerDown={(event) => {
      event.preventDefault();
      onSelect();
    }}
    onMouseEnter={onHover}
  >
    {children}
    {actionLabel ? (
      <span
        className={cn(
          "shrink-0 rounded-full border px-2 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.08em] transition-colors",
          isActive
            ? "border-indigo-400/45 bg-indigo-400/10 text-indigo-200"
            : "border-slate-600/70 text-slate-400",
        )}
      >
        {actionLabel}
      </span>
    ) : null}
  </button>
);

export interface WorkspaceAutocompleteCopyProps {
  title: string;
  meta?: string;
}

export const WorkspaceAutocompleteCopy: React.FC<
  WorkspaceAutocompleteCopyProps
> = ({ title, meta }) => (
  <span className="flex flex-col min-w-0 flex-1 gap-0.5">
    <span className="text-[0.925rem] font-medium text-slate-100 truncate">{title}</span>
    {meta ? (
      <span className="text-xs text-slate-400 truncate">{meta}</span>
    ) : null}
  </span>
);

export interface WorkspaceAutocompletePosterProps {
  src?: string;
  fallbackLetter: string;
}

const WorkspaceAutocompletePosterImage: React.FC<{
  src: string;
  fallbackLetter: string;
}> = ({ src, fallbackLetter }) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className="w-full h-full bg-slate-800 flex items-center justify-center text-[0.6rem] text-slate-500 uppercase font-semibold tracking-wider"
        aria-hidden
      >
        {fallbackLetter}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      decoding="async"
      loading="lazy"
      className={cn(
        "workspace-search__autocomplete-poster-image",
        loaded && "is-loaded",
      )}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
    />
  );
};

export const WorkspaceAutocompletePoster: React.FC<
  WorkspaceAutocompletePosterProps
> = ({ src, fallbackLetter }) => {
  const activeSrc = resolvePosterUrl(src, fallbackLetter);
  return (
    <span className="w-10 h-14 rounded-md overflow-hidden shrink-0 bg-slate-800 relative shadow-sm border border-white/5">
      <WorkspaceAutocompletePosterImage
        key={activeSrc}
        src={activeSrc}
        fallbackLetter={fallbackLetter}
      />
    </span>
  );
};

export interface WorkspaceAutocompleteGroupProps {
  children: React.ReactNode;
}

export const WorkspaceAutocompleteGroup: React.FC<
  WorkspaceAutocompleteGroupProps
> = ({ children }) => (
  <div className="px-2 pt-3 pb-1.5" role="presentation">
    <span className="text-[0.65rem] font-bold tracking-wider text-slate-500 uppercase">
      {children}
    </span>
  </div>
);
