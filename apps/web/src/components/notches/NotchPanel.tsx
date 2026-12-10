import React from "react";
import { X } from "lucide-react";
import { TopFramePanel } from "@/app/TopFramePanels";
import type { NotchName } from "@/app/dynamicNotch";

export interface NotchPanelProps {
  /** Which dynamic notch owns this panel (stamped onto `data-notch-panel`). */
  notch: NotchName;
  /** Unique portal panel key for ghost transitions and `data-frame-panel`. */
  panelName: string;
  /** DOM id referenced by the trigger button's `aria-controls`. */
  id: string;
  className: string;
  /** Visible heading inside the panel top bar. */
  title: string;
  /** Accessible dialog label. */
  dialogLabel: string;
  /** Accessible label for the close button. */
  closeLabel: string;
  /** Optional header action rendered beside the close button (e.g. Settings/Back switch). */
  headerAction?: React.ReactNode;
  /** Optional tab bar rendered directly under the heading. */
  tabs?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Reusable portalled notch dialog primitive.
 * Wraps `TopFramePanel` with standardized accessible dialog semantics, heading bar,
 * TV-aware close control, optional tab strip, and `data-notch-panel` attributes.
 */
export const NotchPanel: React.FC<NotchPanelProps> = ({
  notch,
  panelName,
  id,
  className,
  title,
  dialogLabel,
  closeLabel,
  headerAction,
  tabs,
  onClose,
  children,
}) => (
  <TopFramePanel name={panelName}>
    <section
      id={id}
      className={className}
      data-notch-panel={notch}
      data-notch-panel-open="true"
      role="dialog"
      aria-label={dialogLabel}
    >
      <div className="frame-panel-heading" data-swipe-handle="">
        <h2>{title}</h2>
        <div className="frame-panel-heading__actions">
          {headerAction}
          <button
            type="button"
            data-tv-close=""
            onClick={onClose}
            aria-label={closeLabel}
          >
            <X size={20} />
          </button>
        </div>
      </div>
      {tabs}
      {children}
    </section>
  </TopFramePanel>
);
