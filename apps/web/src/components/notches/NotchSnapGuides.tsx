import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useNotchContext } from "@/app/notchContextValue";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Organic liquid-magnetism snap visual rendered when dragging a dynamic notch
 * close to another notch or merged island:
 * - Soft rounded landing pocket beside the target notch
 * - Fluid hourglass surface-tension bridge smoothly thickening as notches approach
 * (No mechanical centerline rails, crosshairs, or CAD alignment ticks.)
 */
export const NotchSnapGuides: React.FC = () => {
  const { dragState, motion: motionState } = useNotchContext();
  const approach = dragState?.mergeApproach ?? null;
  const reducedMotion = Boolean(motionState.shouldReduceMotion);

  const vw =
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.innerWidth
      : 1024;
  const vh =
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 768;

  if (!dragState || !approach) {
    return <AnimatePresence>{null}</AnimatePresence>;
  }

  const {
    target,
    side,
    closeness,
    locked,
    seamX,
    targetRect,
    draggedRect,
    snapRect,
  } = approach;

  const bayWidth = Math.max(32, Math.min(snapRect.width, vw - 16));
  const bayLeft = clamp(snapRect.left, 4, Math.max(4, vw - bayWidth - 4));
  const bayTop = clamp(snapRect.top, 4, Math.max(4, vh - snapRect.height - 4));
  const bayHeight = Math.max(28, snapRect.height);

  const clampedSeamX = clamp(seamX, 4, vw - 4);
  const dragAnchorX =
    side === "before"
      ? draggedRect.left + draggedRect.width
      : draggedRect.left;

  // Build an organic liquid neck between the facing notch edges
  const dragCy = draggedRect.top + draggedRect.height / 2;
  const targetCy = targetRect.top + targetRect.height / 2;
  const edgeSpan = Math.min(draggedRect.height, targetRect.height) * (0.28 + closeness * 0.34);
  const halfSpan = Math.max(6, edgeSpan / 2);
  const midX = (dragAnchorX + clampedSeamX) / 2;
  const midY = (dragCy + targetCy) / 2;
  const waistHalf = Math.max(3, halfSpan * (0.34 + closeness * 0.48));

  const liquidBridgePath = [
    `M ${dragAnchorX} ${dragCy - halfSpan}`,
    `Q ${midX} ${midY - waistHalf}, ${clampedSeamX} ${targetCy - halfSpan}`,
    `L ${clampedSeamX} ${targetCy + halfSpan}`,
    `Q ${midX} ${midY + waistHalf}, ${dragAnchorX} ${dragCy + halfSpan}`,
    "Z",
  ].join(" ");

  const horizontalGap = Math.abs(clampedSeamX - dragAnchorX);
  const showBridge = horizontalGap > 2 && horizontalGap < 150;
  const guideOpacity = locked
    ? 0.96
    : Math.max(0.24, Math.min(0.88, 0.18 + closeness * 0.72));

  return (
    <AnimatePresence>
      <motion.svg
        key={`snap-guides-${target}`}
        className="notch-snap-guides"
        data-testid="notch-snap-guides"
        data-locked={locked ? "true" : "false"}
        data-side={side}
        width={vw}
        height={vh}
        viewBox={`0 0 ${vw} ${vh}`}
        aria-hidden="true"
        style={{
          ["--snap-closeness" as string]: String(closeness),
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: guideOpacity }}
        exit={{ opacity: 0 }}
        transition={
          reducedMotion
            ? { duration: 0.08 }
            : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
        }
      >
        {/* Fluid liquid surface-tension bridge between facing edges */}
        {showBridge ? (
          <path
            className="notch-snap-guides__bridge"
            data-testid="notch-snap-bridge"
            d={liquidBridgePath}
          />
        ) : null}

        {/* Soft rounded landing pocket silhouette */}
        <rect
          className="notch-snap-guides__bay"
          data-testid="notch-snap-bay"
          x={bayLeft}
          y={bayTop}
          width={bayWidth}
          height={bayHeight}
          rx={18}
          ry={18}
        />
      </motion.svg>
    </AnimatePresence>
  );
};
