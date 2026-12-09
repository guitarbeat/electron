import React, { type RefObject } from "react";
import { motion } from "motion/react";
import {
  NOTCH_CONFIG,
  getNotchMemberStyleVars,
  getNotchSurfaceEdge,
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
 * magnetic hover physics, free drag-to-reposition, and drag-to-merge across all notches.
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
  const groupMeta = notchContext.getNotchGroupMeta(name);
  const { position } = groupMeta;
  const { edge, align } = position;
  const surfaceEdge = getNotchSurfaceEdge(position);
  const memberStyle = getNotchMemberStyleVars(groupMeta, name);
  const currentAnchor = toNotchAnchorId(position);

  useNotchMagneticPhysics(hostRef);
  useNotchRepositionDrag({
    name,
    isOpen,
    currentAnchor,
    groupMembers: groupMeta.members,
    hostRef,
    onDragStateChange: notchContext.setDragState,
    onMergeInto: (targetNotch) => notchContext.mergeNotches(name, targetNotch),
    onCommitPosition: (nextPosition) =>
      notchContext.moveNotchToPosition(name, nextPosition),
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
      data-notch-surface={surfaceEdge}
      data-notch-free={position.free ? "true" : undefined}
      data-notch-merged={groupMeta.isMerged ? "true" : undefined}
      data-notch-open={isOpen ? "true" : "false"}
      style={memberStyle as React.CSSProperties | undefined}
      aria-hidden="true"
      {...motionConfig.getNotchMotionProps(name)}
    />
  );
};

/**
 * Legacy export kept for layout compatibility; notches can now be dropped freely
 * anywhere inside the viewport rather than only into 6 fixed perimeter boxes.
 */
export const NotchDropZones: React.FC = () => null;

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
