import React, { type RefObject } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import {
  DYNAMIC_NOTCH_NAMES,
  NOTCH_ANCHORS,
  NOTCH_ANCHOR_IDS,
  NOTCH_CONFIG,
  toNotchAnchorId,
  useNotchMagneticPhysics,
  useNotchRepositionDrag,
  type NotchName,
} from "@/app/dynamicNotch";
import { useNotchContext, type NotchMotionState } from "@/app/notchContextValue";

export interface DynamicNotchBackdropProps {
  name: NotchName;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  hostRef: RefObject<HTMLElement | null>;
  /** Optional motion override; defaults to the unified NotchContext motion state. */
  motionState?: NotchMotionState;
}

/**
 * Shared interactive notch backdrop twin. Automatically registers
 * magnetic hover physics and drag-to-reposition across all 6 perimeter anchor slots.
 */
export const DynamicNotchBackdrop: React.FC<DynamicNotchBackdropProps> = ({
  name,
  isOpen,
  hostRef,
  motionState,
}) => {
  const notchContext = useNotchContext();
  const motionConfig = motionState ?? notchContext.motion;
  const { pulseOnMovieSelect } = NOTCH_CONFIG[name];
  const position = notchContext.getNotchPosition(name);
  const { edge, align } = position;
  const currentAnchor = toNotchAnchorId(position);

  useNotchMagneticPhysics(hostRef);
  useNotchRepositionDrag({
    name,
    isOpen,
    currentAnchor,
    hostRef,
    onDragStateChange: notchContext.setDragState,
    onCommitAnchor: (targetAnchor) => notchContext.moveNotch(name, targetAnchor),
  });

  const motionKey = pulseOnMovieSelect
    ? `notch-${name}-${motionConfig.movieSelectPulse}`
    : `notch-${name}`;

  return (
    <motion.span
      key={motionKey}
      className="dyn-notch"
      data-notch={name}
      data-notch-slot={name}
      data-notch-edge={edge}
      data-notch-align={align}
      data-notch-open={isOpen ? "true" : "false"}
      aria-hidden="true"
      {...motionConfig.getNotchMotionProps(name)}
    />
  );
};

/**
 * Perimeter magnetic landing zones shown only while dragging a notch to a new anchor slot.
 * Portalled directly into document.body below `.viewport-frame` so the real difference-blended
 * notch body and its icon always glide together above the drop targets.
 */
export const NotchDropZones: React.FC = () => {
  const { dragState, positions } = useNotchContext();
  if (!dragState) return null;

  const draggedAnchor = toNotchAnchorId(positions[dragState.notch]);

  const content = (
    <div className="dyn-notch-drop-zones" aria-hidden="true">
      {NOTCH_ANCHOR_IDS.map((anchorId) => {
        const { edge, align } = NOTCH_ANCHORS[anchorId];
        const isOrigin = anchorId === draggedAnchor;
        const isActive = dragState.hoverAnchor === anchorId;
        const isOccupied = DYNAMIC_NOTCH_NAMES.some(
          (id) =>
            id !== dragState.notch &&
            toNotchAnchorId(positions[id]) === anchorId,
        );

        return (
          <div
            key={anchorId}
            className="dyn-notch-drop-zone"
            data-drop-anchor={anchorId}
            data-notch-edge={edge}
            data-notch-align={align}
            data-drop-active={isActive ? "true" : "false"}
            data-drop-origin={isOrigin ? "true" : "false"}
          >
            <span>
              {isOrigin ? "Current" : isOccupied ? "Swap" : "Move here"}
            </span>
          </div>
        );
      })}
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(content, document.body);
  }
  return content;
};

export interface NotchHintBarProps {
  shouldReduceMotion?: boolean | null;
  status: React.ReactNode;
  actions?: React.ReactNode;
  closeLabel: string;
  onClose: () => void;
}

/**
 * Shared inline hint & action strip rendered beneath expanded Search and Add notches.
 */
export const NotchHintBar: React.FC<NotchHintBarProps> = ({
  shouldReduceMotion,
  status,
  actions,
  closeLabel,
  onClose,
}) => {
  const notchContext = useNotchContext();
  const reducedMotion =
    shouldReduceMotion ?? notchContext.motion.shouldReduceMotion;

  return (
    <motion.div
      className="dyn-notch-hint"
      aria-live="polite"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="dyn-notch-hint__status">{status}</span>
      <span className="dyn-notch-hint__actions">
        {actions}
        <button
          type="button"
          className="dyn-notch-hint__close"
          aria-label={closeLabel}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClose}
        >
          <span>Close</span>
          <kbd aria-hidden="true">Esc</kbd>
        </button>
      </span>
    </motion.div>
  );
};
