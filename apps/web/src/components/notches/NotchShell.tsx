import React, { useRef } from "react";
import {
  getNotchMemberStyleVars,
  getNotchSlotRestWidthExpr,
  getNotchSurfaceEdge,
  type NotchName,
} from "@/app/dynamicNotch";
import { useNotchContext } from "@/app/notchContextValue";
import { DynamicNotchBackdrop } from "./DynamicNotchPrimitives";

export interface NotchShellProps {
  /** Declarative notch ID from NOTCH_REGISTRY. */
  name: NotchName;
  /** Host element tag ("div" or "form"). Defaults to "div". */
  as?: "div" | "form";
  /** Whether this notch is currently expanded. */
  isOpen: boolean;
  /** Whether a compact status badge is visible while collapsed (e.g. active search query). */
  hasBadge?: boolean;
  /** Triggered by grip click/drag to open the notch. */
  onOpen: () => void;
  /** Triggered by grip click/drag to close the notch. */
  onClose: () => void;
  className?: string;
  role?: React.AriaRole;
  "aria-label"?: string;
  "data-testid"?: string;
  inert?: boolean;
  onBlur?: React.FocusEventHandler<HTMLElement>;
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
  onPointerDown?: React.PointerEventHandler<HTMLElement>;
  children: React.ReactNode;
}

/**
 * Reusable shell primitive for any dynamic frame notch.
 * Automatically mounts the animated backdrop, magnetic physics, free anywhere
 * repositioning, drag-to-merge grouping, and standardized `data-notch-*` attributes.
 */
export const NotchShell: React.FC<NotchShellProps> = ({
  name,
  as = "div",
  isOpen,
  hasBadge = false,
  onOpen,
  onClose,
  className,
  role,
  "aria-label": ariaLabel,
  "data-testid": testId,
  inert,
  onBlur,
  onSubmit,
  onPointerDown,
  children,
}) => {
  const hostRef = useRef<HTMLElement | null>(null);
  const { activeNotch, dragState, expandedMultiNotchLeader, getNotchGroupMeta } =
    useNotchContext();
  const groupMeta = getNotchGroupMeta(name);
  const { position } = groupMeta;
  const { edge, align } = position;
  const surfaceEdge = getNotchSurfaceEdge(position);
  const memberStyle = getNotchMemberStyleVars(groupMeta, name);

  const mergeApproach = dragState?.mergeApproach ?? null;
  const isMorphTarget = Boolean(
    mergeApproach &&
      (mergeApproach.target === name ||
        groupMeta.members?.includes(mergeApproach.target)),
  );
  const isMergeTarget = Boolean(
    dragState?.mergeTarget &&
      (dragState.mergeTarget === name ||
        groupMeta.members?.includes(dragState.mergeTarget)),
  );
  const isMultiExpanded = Boolean(
    groupMeta.isMerged && expandedMultiNotchLeader === groupMeta.leader,
  );
  const groupActiveMember =
    groupMeta.isMerged &&
    activeNotch &&
    groupMeta.members?.includes(activeNotch)
      ? activeNotch
      : null;

  // Hide sibling icons while an inline input capsule (Search or Add) owns the merged bar
  const isGroupOccluded = Boolean(
    groupMeta.isMerged &&
      !isOpen &&
      (activeNotch === "search" || activeNotch === "add") &&
      groupMeta.members?.includes(activeNotch),
  );

  const hostStyle: Record<string, string> | undefined =
    isMorphTarget && dragState && mergeApproach
      ? {
          ...(memberStyle ?? {}),
          "--notch-morph-progress": String(mergeApproach.closeness),
          "--notch-incoming-w": getNotchSlotRestWidthExpr(dragState.notch),
        }
      : memberStyle;

  const sharedDataProps = {
    "data-testid": testId,
    "data-notch-slot": name,
    "data-notch-edge": edge,
    "data-notch-align": align,
    "data-notch-surface": surfaceEdge,
    "data-notch-free": position.free ? "true" : undefined,
    "data-notch-merged": groupMeta.isMerged ? "true" : undefined,
    "data-notch-group-index": groupMeta.isMerged
      ? String(groupMeta.index)
      : undefined,
    "data-notch-group-leader": groupMeta.isMerged
      ? groupMeta.leader
      : undefined,
    "data-group-active": groupActiveMember ?? undefined,
    "data-notch-group-occluded": isGroupOccluded ? "true" : undefined,
    "data-multi-notch-expanded": isMultiExpanded ? "true" : undefined,
    "data-merge-morphing": isMorphTarget ? "true" : undefined,
    "data-merge-side":
      isMorphTarget && mergeApproach ? mergeApproach.side : undefined,
    "data-merge-target": isMergeTarget ? "true" : undefined,
    "data-notch-open": isOpen ? "true" : "false",
    "data-notch-has-badge": hasBadge ? "true" : undefined,
    style: hostStyle as React.CSSProperties | undefined,
  };

  const backdrop = (
    <DynamicNotchBackdrop
      name={name}
      isOpen={isOpen}
      onOpen={onOpen}
      onClose={onClose}
      hostRef={hostRef}
    />
  );

  if (as === "form") {
    return (
      <form
        ref={hostRef as React.RefObject<HTMLFormElement | null>}
        className={className}
        role={role}
        aria-label={ariaLabel}
        inert={inert}
        onBlur={onBlur}
        onSubmit={onSubmit}
        onPointerDown={onPointerDown}
        {...sharedDataProps}
      >
        {backdrop}
        {children}
      </form>
    );
  }

  return (
    <div
      ref={hostRef as React.RefObject<HTMLDivElement | null>}
      className={className}
      role={role}
      aria-label={ariaLabel}
      inert={inert}
      onBlur={onBlur}
      onPointerDown={onPointerDown}
      {...sharedDataProps}
    >
      {backdrop}
      {children}
    </div>
  );
};
