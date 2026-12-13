import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  CrossIcon,
  InfoCircleIcon,
} from "@/branding";
import { useAudio } from "@/hooks/ui/useAudio";

export interface ToastProps {
  message: string;
  type: "success" | "error" | "info";
  onDismiss?: () => void;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
  position?: "top-right" | "top-center" | "bottom-right";
  persistent?: boolean;
}

const EXIT_DURATION_MS = 180;

export const Toast: React.FC<ToastProps> = ({
  message,
  type,
  onDismiss,
  duration = 3200,
  actionLabel,
  onAction,
  position: _position = "bottom-right",
  persistent = false,
}) => {
  const { playSuccess, playError, playPop } = useAudio();
  const [isExiting, setIsExiting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const audioRef = useRef({ playSuccess, playError, playPop });
  audioRef.current = { playSuccess, playError, playPop };

  const dismissedRef = useRef(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remainingRef = useRef(duration);
  const startedAtRef = useRef<number>(Date.now());

  const clearTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const triggerDismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    clearTimers();
    setIsExiting(true);
    dismissTimerRef.current = setTimeout(() => {
      onDismissRef.current?.();
    }, EXIT_DURATION_MS);
  }, [clearTimers]);

  useEffect(() => {
    if (type === "success") audioRef.current.playSuccess();
    else if (type === "error") audioRef.current.playError();
    else audioRef.current.playPop();
  }, [type]);

  useEffect(() => {
    remainingRef.current = duration;
  }, [duration]);

  useEffect(() => {
    if (persistent || duration <= 0 || dismissedRef.current) {
      return undefined;
    }

    if (isPaused) {
      clearTimers();
      return undefined;
    }

    const remaining = Math.max(0, remainingRef.current);
    startedAtRef.current = Date.now();

    exitTimerRef.current = setTimeout(
      () => setIsExiting(true),
      Math.max(0, remaining - EXIT_DURATION_MS),
    );
    dismissTimerRef.current = setTimeout(() => {
      if (!dismissedRef.current) {
        dismissedRef.current = true;
        onDismissRef.current?.();
      }
    }, remaining);

    return clearTimers;
  }, [clearTimers, duration, isPaused, persistent]);

  useEffect(() => clearTimers, [clearTimers]);

  const pauseTimer = useCallback(() => {
    if (persistent || duration <= 0 || dismissedRef.current) return;
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(250, remainingRef.current - elapsed);
    setIsPaused(true);
  }, [duration, persistent]);

  const resumeTimer = useCallback(() => {
    if (persistent || duration <= 0 || dismissedRef.current) return;
    setIsPaused(false);
  }, [duration, persistent]);

  const icon = useMemo(() => {
    switch (type) {
      case "success":
        return (
          <span className="toast-notification__icon" aria-hidden="true">
            <CheckIcon size={13} />
          </span>
        );
      case "error":
        return (
          <span className="toast-notification__icon" aria-hidden="true">
            <AlertCircleIcon size={14} strokeWidth={1.9} />
          </span>
        );
      case "info":
      default:
        return (
          <span className="toast-notification__icon" aria-hidden="true">
            <InfoCircleIcon size={14} strokeWidth={1.9} />
          </span>
        );
    }
  }, [type]);

  const showProgress = !persistent && duration > 0;
  const durationStyle = showProgress
    ? ({ "--toast-duration": `${duration}ms` } as React.CSSProperties)
    : undefined;

  return (
    <div
      role={type === "error" ? "alert" : "status"}
      aria-live={type === "error" ? "assertive" : "polite"}
      data-toast-type={type}
      className={[
        "toast-notification",
        `toast--${type}`,
        isExiting ? "is-exiting" : "",
        isPaused ? "is-paused" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={durationStyle}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      onFocus={pauseTimer}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          resumeTimer();
        }
      }}
    >
      <div className="toast-notification__body">
        {icon}

        <span className="toast-notification__message">{message}</span>

        {(actionLabel && onAction) || onDismiss ? (
          <div className="toast-notification__actions">
            {actionLabel && onAction && (
              <button
                type="button"
                className="toast-notification__action"
                onClick={() => {
                  onAction();
                  triggerDismiss();
                }}
                aria-label={actionLabel}
              >
                {actionLabel}
              </button>
            )}

            {onDismiss && (
              <button
                type="button"
                className="toast-notification__dismiss"
                onClick={triggerDismiss}
                aria-label="Dismiss notification"
                title="Dismiss notification"
              >
                <CrossIcon size={12} strokeWidth={2.2} />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {showProgress && (
        <span className="toast-notification__progress" aria-hidden="true" />
      )}
    </div>
  );
};
