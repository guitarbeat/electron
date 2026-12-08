import React from "react";
import type { NotchName } from "@/app/dynamicNotch";
import { useNotchContext } from "@/app/notchContextValue";
import { PixelNotchIcon, type PixelNotchIconName } from "@/components/ui/PixelNotchIcons";
import { NotchHintBar } from "./DynamicNotchPrimitives";

export interface NotchInputShellProps {
  /** Notch ID used to derive edge metadata. */
  notch: NotchName;
  /** Whether the expandable input capsule is open. */
  isExpanded: boolean;
  /** Optional capsule wrapper class (e.g. `.y2k-search-capsule`) wrapping trigger + field. */
  capsuleClassName?: string;
  /** Artwork icon rendered inside the collapsed trigger button. */
  icon: PixelNotchIconName;
  /** Short visible label beneath/beside the trigger icon. */
  triggerLabel: string;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  triggerAriaLabel: string;
  triggerTitle: string;
  triggerTooltip: string;
  controlsId: string;
  onTriggerClick: () => void;
  /** Optional compact status badge displayed next to the trigger when collapsed. */
  statusBadge?: React.ReactNode;
  /** Input element and inline clear/kbd/submit controls rendered inside the expanded field. */
  fieldChildren: React.ReactNode;
  /** Optional inline hint bar rendered below the expanded capsule. */
  hint?: {
    status: React.ReactNode;
    actions?: React.ReactNode;
    closeLabel: string;
    onClose: () => void;
  } | null;
  /** Optional footer strip below the hint bar (e.g. quick-pick chips). */
  footer?: React.ReactNode;
}

/**
 * Shared expandable input notch body used by both Search and Add notches.
 * Unifies the artwork trigger, collapsible capsule field, inline hint bar, and optional footer.
 */
export const NotchInputShell: React.FC<NotchInputShellProps> = ({
  notch,
  isExpanded,
  capsuleClassName,
  icon,
  triggerLabel,
  triggerRef,
  triggerAriaLabel,
  triggerTitle,
  triggerTooltip,
  controlsId,
  onTriggerClick,
  statusBadge,
  fieldChildren,
  hint,
  footer,
}) => {
  const { getNotchPosition } = useNotchContext();
  const { edge } = getNotchPosition(notch);

  const triggerAndField = (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="y2k-symbol-control__trigger y2k-symbol-control__trigger--artwork"
        aria-label={triggerAriaLabel}
        title={triggerTitle}
        data-notch-trigger={edge}
        data-notch-tip={triggerTooltip}
        aria-expanded={isExpanded}
        aria-controls={controlsId}
        onClick={onTriggerClick}
      >
        <PixelNotchIcon name={icon} className="frame-command-art" />
        <span className="frame-command-label" aria-hidden="true">
          {triggerLabel}
        </span>
      </button>

      {statusBadge}

      <div className="y2k-symbol-control__field" hidden={!isExpanded}>
        {fieldChildren}
      </div>
    </>
  );

  return (
    <>
      {capsuleClassName ? (
        <div className={capsuleClassName}>{triggerAndField}</div>
      ) : (
        triggerAndField
      )}

      {hint ? (
        <NotchHintBar
          status={hint.status}
          actions={hint.actions}
          closeLabel={hint.closeLabel}
          onClose={hint.onClose}
        />
      ) : null}

      {footer}
    </>
  );
};
