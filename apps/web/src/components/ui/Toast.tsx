import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon } from "@/common/Icons";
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
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="8" cy="8" r="6.25" />
              <line x1="8" y1="5" x2="8" y2="8.6" />
              <circle cx="8" cy="11.2" r="0.65" fill="currentColor" stroke="none" />
            </svg>
          </span>
        );
      case "info":
      default:
        return (
          <span className="toast-notification__icon" aria-hidden="true">
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="8" cy="8" r="6.25" />
              <line x1="8" y1="7.4" x2="8" y2="11" />
              <circle cx="8" cy="4.9" r="0.65" fill="currentColor" stroke="none" />
            </svg>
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
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" />
                  <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" />
                </svg>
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
