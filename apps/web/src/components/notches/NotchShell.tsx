import React, { useRef } from "react";
import type { NotchName } from "@/app/dynamicNotch";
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
 * Automatically mounts the animated backdrop, magnetic physics, draggable anchor
 * repositioning, and standardized `data-notch-*` state attributes.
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
  const { getNotchPosition } = useNotchContext();
  const { edge, align } = getNotchPosition(name);

  const sharedDataProps = {
    "data-testid": testId,
    "data-notch-slot": name,
    "data-notch-edge": edge,
    "data-notch-align": align,
    "data-notch-open": isOpen ? "true" : "false",
    "data-notch-has-badge": hasBadge ? "true" : undefined,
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
