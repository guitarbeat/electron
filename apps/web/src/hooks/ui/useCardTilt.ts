import { useCallback, useEffect, useRef, type MouseEvent } from "react";
import { useMotionValue, useSpring } from "motion/react";
import {
  hasHoverCapability,
  prefersReducedMotion,
  subscribeMediaQuery,
} from "@/utils";

const TILT_MAX_DEG = 4;

export function useCardTilt<T extends HTMLElement = HTMLDivElement>({
  disabled = false,
}: { disabled?: boolean } = {}) {
  const ref = useRef<T | null>(null);
  const raf = useRef<number>(0);
  const coordsRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const prefersReduced = useRef(false);
  const isDisabled = useRef(disabled);
  const sheenX = useMotionValue(50);
  const sheenY = useMotionValue(50);
  const springSheenX = useSpring(sheenX, { stiffness: 100, damping: 14 });
  const springSheenY = useSpring(sheenY, { stiffness: 100, damping: 14 });

  useEffect(() => {
    isDisabled.current = disabled;
  }, [disabled]);

  useEffect(() => {
    const unsubX = springSheenX.on("change", (value) => {
      ref.current?.style.setProperty("--sheen-x", `${value}%`);
    });
    const unsubY = springSheenY.on("change", (value) => {
      ref.current?.style.setProperty("--sheen-y", `${value}%`);
    });
    return () => {
      unsubX();
      unsubY();
    };
  }, [springSheenX, springSheenY]);

  useEffect(() => {
    prefersReduced.current = prefersReducedMotion();
    const unsub = subscribeMediaQuery(
      "(prefers-reduced-motion: reduce)",
      (e: MediaQueryListEvent) => {
        prefersReduced.current = e.matches;
      },
    );
    return () => {
      unsub();
      if (raf.current) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
      }
    };
  }, []);

  const onMouseEnter = useCallback(() => {
    if (prefersReduced.current || isDisabled.current || !hasHoverCapability()) {
      return;
    }
    const el = ref.current;
    if (!el) return;
    el.style.willChange = "transform";
    el.style.transition =
      "transform 80ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1))";
  }, []);

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      if (
        prefersReduced.current ||
        isDisabled.current ||
        !hasHoverCapability()
      ) {
        return;
      }
      coordsRef.current = { clientX: e.clientX, clientY: e.clientY };

      if (raf.current !== 0) return;

      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        const el = ref.current;
        const coords = coordsRef.current;
        if (!el || !coords) return;

        const r = el.getBoundingClientRect();
        const width = r.width || 1;
        const height = r.height || 1;
        const x = coords.clientX - r.left;
        const y = coords.clientY - r.top;
        const dx = Math.max(-1, Math.min(1, (x / width - 0.5) * 2));
        const dy = Math.max(-1, Math.min(1, (y / height - 0.5) * 2));
        const rotY = dx * TILT_MAX_DEG;
        const rotX = -dy * TILT_MAX_DEG;

        el.style.transition = "none";
        el.style.transform = `perspective(1000px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
        sheenX.set((dx + 1) * 0.5 * 100);
        sheenY.set((dy + 1) * 0.5 * 100);
      });
    },
    [sheenX, sheenY],
  );

  const onMouseLeave = useCallback(() => {
    if (raf.current) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    }
    coordsRef.current = null;
    const el = ref.current;
    if (!el) return;
    el.style.transition =
      "transform 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1))";
    el.style.transform = "perspective(1000px) rotateX(0deg) rotateY(0deg)";
    el.style.willChange = "auto";
    sheenX.set(50);
    sheenY.set(50);
  }, [sheenX, sheenY]);

  return { ref, onMouseEnter, onMouseMove, onMouseLeave };
}
