import React, { type RefObject } from "react";
import { motion } from "motion/react";
import {
  NOTCH_CONFIG,
  useNotchGripDrag,
  useNotchMagneticPhysics,
  type NotchName,
} from "@/app/dynamicNotch";
import type { NotchMotionState } from "./useNotchMotion";

export interface DynamicNotchBackdropProps {
  name: NotchName;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  hostRef: RefObject<HTMLElement | null>;
  motionState: NotchMotionState;
}

/**
 * Shared interactive notch backdrop & drag grip twin. Automatically registers
 * magnetic hover physics and edge-aware grip dragging for the given notch.
 */
export const DynamicNotchBackdrop: React.FC<DynamicNotchBackdropProps> = ({
  name,
  isOpen,
  onOpen,
  onClose,
  hostRef,
  motionState,
}) => {
  const { edge, pulseOnMovieSelect } = NOTCH_CONFIG[name];

  useNotchMagneticPhysics(hostRef);

  const grip = useNotchGripDrag({
    edge,
    isOpen,
    onOpen,
    onClose,
    hostRef,
  });

  const motionKey = pulseOnMovieSelect
    ? `notch-${name}-${motionState.movieSelectPulse}`
    : `notch-${name}`;

  return (
    <motion.span
      key={motionKey}
      className="dyn-notch"
      data-notch={name}
      aria-hidden="true"
      {...motionState.getNotchMotionProps(name)}
    >
      <i className="dyn-notch__grip" {...grip} />
    </motion.span>
  );
};

export interface NotchHintBarProps {
  shouldReduceMotion: boolean | null;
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
}) => (
  <motion.div
    className="dyn-notch-hint"
    aria-live="polite"
    initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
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
