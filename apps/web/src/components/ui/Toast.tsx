import React, { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "./Primitives";
import { CheckIcon } from "@/common/Icons";
import { useAudio } from "@/hooks/ui/useAudio";
import { colors, motion as motionToken } from "@/theme/tokens";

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

const TOAST_STYLES = {
  error: {
    backgroundColor: "rgba(18, 12, 16, 0.94)",
    borderColor: "rgba(248, 113, 113, 0.45)",
    iconColor: "#f87171",
    shadow:
      "0 12px 28px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
  },
  success: {
    backgroundColor: "rgba(11, 15, 23, 0.94)",
    borderColor: "rgba(245, 196, 81, 0.38)",
    iconColor: "#34d399",
    shadow:
      "0 12px 28px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 243, 214, 0.12)",
  },
  info: {
    backgroundColor: "rgba(11, 15, 23, 0.94)",
    borderColor: "rgba(148, 163, 184, 0.32)",
    iconColor: "#38bdf8",
    shadow:
      "0 12px 28px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
  },
} as const;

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
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const audioRef = useRef({ playSuccess, playError, playPop });
  audioRef.current = { playSuccess, playError, playPop };

  useEffect(() => {
    if (type === "success") audioRef.current.playSuccess();
    else if (type === "error") audioRef.current.playError();
    else audioRef.current.playPop();
  }, [type]);

  useEffect(() => {
    if (duration > 0 && !persistent) {
      const exitTimer = setTimeout(
        () => setIsExiting(true),
        Math.max(0, duration - 220),
      );
      const dismissTimer = setTimeout(() => {
        onDismissRef.current?.();
      }, duration);
      return () => {
        clearTimeout(exitTimer);
        clearTimeout(dismissTimer);
      };
    }
    return undefined;
  }, [duration, persistent]);

  const handleDismiss = () => {
    setIsExiting(true);
    setTimeout(() => onDismissRef.current?.(), 180);
  };

  const styles = TOAST_STYLES[type] || TOAST_STYLES.info;

  const icon = useMemo(() => {
    switch (type) {
      case "success":
        return (
          <span
            aria-hidden
            style={{
              width: "1.45rem",
              height: "1.45rem",
              borderRadius: "999px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "0 0 auto",
              color: styles.iconColor,
              background: "rgba(52, 211, 153, 0.16)",
              border: "1px solid rgba(52, 211, 153, 0.38)",
            }}
          >
            <CheckIcon size={13} style={{ color: styles.iconColor }} />
          </span>
        );
      case "error":
        return (
          <span
            aria-hidden
            style={{
              width: "1.45rem",
              height: "1.45rem",
              borderRadius: "999px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "0 0 auto",
              fontSize: "0.8rem",
              color: styles.iconColor,
              background: "rgba(248, 113, 113, 0.16)",
              border: "1px solid rgba(248, 113, 113, 0.38)",
            }}
          >
            !
          </span>
        );
      case "info":
      default:
        return (
          <span
            aria-hidden
            style={{
              width: "1.45rem",
              height: "1.45rem",
              borderRadius: "999px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "0 0 auto",
              fontSize: "0.78rem",
              color: styles.iconColor,
              background: "rgba(56, 189, 248, 0.16)",
              border: "1px solid rgba(56, 189, 248, 0.35)",
            }}
          >
            i
          </span>
        );
    }
  }, [styles.iconColor, type]);

  return (
    <Card
      variant="elevated"
      role={type === "error" ? "alert" : "status"}
      aria-live={type === "error" ? "assertive" : "polite"}
      className={`toast-notification toast--${type}${isExiting ? " is-exiting" : ""}`}
      style={{
        width: "auto",
        maxWidth: "min(23rem, calc(100vw - 1.5rem))",
        height: "auto",
        minHeight: "unset",
        alignSelf: "flex-start",
        padding: "0.42rem 0.65rem",
        borderRadius: "999px",
        backgroundColor: styles.backgroundColor,
        borderColor: styles.borderColor,
        borderWidth: "1px",
        boxShadow: styles.shadow,
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        animation: isExiting
          ? "toast-slide-out 0.18s cubic-bezier(0.4, 0, 0.2, 1) forwards"
          : "toast-slide-in 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          color: "#f8fafc",
          width: "100%",
          minHeight: "fit-content",
        }}
      >
        {icon}

        <span
          style={{
            fontSize: "0.78rem",
            fontWeight: 650,
            lineHeight: 1.25,
            wordBreak: "normal",
            overflowWrap: "anywhere",
            flex: "1 1 auto",
            minWidth: 0,
            color: "#f8fafc",
          }}
        >
          {message}
        </span>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.25rem",
            flex: "0 0 auto",
            marginLeft: "0.15rem",
          }}
        >
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={() => {
                onAction();
                handleDismiss();
              }}
              aria-label={actionLabel}
              style={{
                border: "1px solid rgba(245, 196, 81, 0.45)",
                background: "rgba(245, 196, 81, 0.14)",
                color: "#fde68a",
                borderRadius: "999px",
                padding: "0.16rem 0.55rem",
                minHeight: "1.55rem",
                cursor: "pointer",
                fontSize: "0.7rem",
                fontWeight: 750,
                letterSpacing: "0.02em",
                whiteSpace: "nowrap",
                transition: `transform ${motionToken.duration.button} ${motionToken.easing.ease}, border-color ${motionToken.duration.button} ${motionToken.easing.ease}, background-color ${motionToken.duration.button} ${motionToken.easing.ease}`,
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = "rgba(245, 196, 81, 0.24)")
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = "rgba(245, 196, 81, 0.14)")
              }
            >
              {actionLabel}
            </button>
          )}

          {onDismiss && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss notification"
              title="Dismiss notification"
              style={{
                background: "none",
                border: "none",
                color: isExiting ? "transparent" : "rgba(226, 232, 240, 0.68)",
                cursor: "pointer",
                padding: "0.15rem 0.25rem",
                fontSize: "0.82rem",
                lineHeight: 1,
                borderRadius: "999px",
                transition: `color ${motionToken.duration.button} ${motionToken.easing.ease}`,
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.color = colors.textPrimary)
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.color = "rgba(226, 232, 240, 0.68)")
              }
            >
              ✕
            </button>
          )}
        </div>
      </div>
    </Card>
  );
};
