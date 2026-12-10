/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useMemo, useRef } from "react";
import type { FC, ReactNode, CSSProperties } from "react";
import { createPortal } from "react-dom";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button } from "./Primitives";
import { getModalOverlayStyle, trapFocusOnTab } from "./uiUtils";
import {
  createMinigameBackdropVariants,
  createMinigameModalVariants,
  crtScanlineSweepVariants,
} from "./minigameModalMotion";
import { useAudio } from "@/hooks/ui/useAudio";
import { mediaBreakpoints, useMediaQuery } from "@/hooks/ui/useMediaQuery";
import { useModalBehavior } from "@/hooks/ui/useModalBehavior";
import { useSwipeToDismiss } from "@/hooks/ui/useSwipeToDismiss";
import {
  colors,
  shadows,
  spacing,
  typography,
  radius,
  zIndex,
  motion as motionToken,
} from "@/theme/tokens";

// ─── ConfirmDialog ────────────────────────────────────────────────────────────

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: "danger" | "primary";
  isLoading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  onConfirm,
  onCancel,
  variant = "danger",
  isLoading = false,
}) => {
  const { playPop, playClick } = useAudio();

  const handleConfirm = () => {
    playClick();
    onConfirm();
  };

  const handleCancel = () => {
    playPop();
    onCancel();
  };

  const variantClass =
    variant === "primary"
      ? "confirm-dialog-content-primary"
      : "confirm-dialog-content-danger";

  return (
    <AlertDialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="confirm-dialog-overlay" />
        <AlertDialog.Content
          className={`confirm-dialog-content ${variantClass}`}
        >
          <AlertDialog.Title className="confirm-dialog-title">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="confirm-dialog-message">
            {message}
          </AlertDialog.Description>
          <div className="confirm-dialog-actions">
            <AlertDialog.Cancel asChild>
              <Button
                variant="ghost"
                onClick={handleCancel}
                disabled={isLoading}
              >
                {cancelText}
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                variant={variant}
                onClick={handleConfirm}
                isLoading={isLoading}
              >
                {confirmText}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
};

// ─── MinigameModal ────────────────────────────────────────────────────────────

interface MinigameModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  maxWidth?: number;
  maxHeight?: number;
  children: React.ReactNode;
  ariaLabel?: string;
  closeDisabled?: boolean;
  closeDisabledLabel?: string;
  isUnstyled?: boolean;
}

export const MinigameModal: React.FC<MinigameModalProps> = ({
  isOpen,
  onClose,
  title,
  maxWidth = 520,
  maxHeight = 720,
  children,
  ariaLabel = "Dialog",
  closeDisabled = false,
  closeDisabledLabel = "Please wait for the current action to finish.",
  isUnstyled = false,
}) => {
  const isMobileShell = useMediaQuery(mediaBreakpoints.mobile);
  const isPhoneLandscape = useMediaQuery(mediaBreakpoints.phoneLandscape);
  const prefersReducedMotion = useMediaQuery(
    "(prefers-reduced-motion: reduce)",
  );
  const motionReduced = useReducedMotion();
  const shouldReduceMotion = Boolean(prefersReducedMotion || motionReduced);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const { handleClose } = useModalBehavior({
    isOpen,
    onClose,
    closeDisabled,
    containerRef: dialogRef,
    initialFocusRef: closeButtonRef,
  });

  useSwipeToDismiss({
    ref: dialogRef,
    isOpen,
    disabled: closeDisabled,
    onDismiss: handleClose,
  });

  const backdropVariants = useMemo(
    () => createMinigameBackdropVariants(shouldReduceMotion),
    [shouldReduceMotion],
  );
  const modalVariants = useMemo(
    () =>
      createMinigameModalVariants({
        reducedMotion: shouldReduceMotion,
        isMobile: isMobileShell,
      }),
    [isMobileShell, shouldReduceMotion],
  );

  if (typeof document === "undefined") return null;

  const overlayAlign = isMobileShell
    ? ("flex-end" as const)
    : ("center" as const);
  const dialogEyebrow = title ? "Quick action" : "Workspace panel";
  const surfaceStyles: CSSProperties = isMobileShell
    ? {
        position: "relative",
        width: "100%",
        maxWidth: isPhoneLandscape ? "min(560px, 100%)" : "560px",
        height: "auto",
        maxHeight: `min(${maxHeight}px, calc(${isPhoneLandscape ? "95dvh" : "92dvh"} - env(safe-area-inset-bottom, 0px)))`,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        overflow: "clip",
        background:
          "linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 20%), linear-gradient(180deg, rgba(48, 30, 45, 0.98) 0%, rgba(24, 16, 25, 0.98) 100%)",
        borderRadius: `${radius.xl} ${radius.xl} 0 0`,
        border: `1px solid ${colors.borderSecondary}55`,
        borderBottom: "none",
        boxShadow: `${shadows.floating}, 0 0 0 1px rgba(255,255,255,0.06) inset, 0 0 36px rgba(255,127,198,0.16)`,
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }
    : {
        position: "relative",
        width: "min(100vw, 100%)",
        height: "min(100vh, 100%)",
        maxWidth: `min(${maxWidth}px, 100vw)`,
        maxHeight: `min(${maxHeight}px, 100dvh)`,
        display: "flex",
        flexDirection: "column",
        overflow: "clip",
        background:
          "linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 20%), linear-gradient(180deg, rgba(48, 30, 45, 0.98) 0%, rgba(24, 16, 25, 0.98) 100%)",
        borderRadius: radius.xl,
        border: `1px solid ${colors.borderSecondary}55`,
        boxShadow: `${shadows.floating}, 0 0 0 1px rgba(255,255,255,0.06) inset, 0 0 36px rgba(255,127,198,0.16)`,
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
      };

  const closeButtonStyle: CSSProperties = {
    width: isMobileShell ? 44 : 40,
    height: isMobileShell ? 44 : 40,
    padding: 0,
    borderRadius: radius.full,
    background:
      "linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.08) 100%), rgba(41, 26, 37, 0.74)",
    color: "#fff3f7",
    border: `1px solid ${colors.borderSecondary}45`,
    cursor: closeDisabled ? "not-allowed" : "pointer",
    opacity: closeDisabled ? 0.45 : 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: shadows.button,
    transition: `transform ${motionToken.duration.button} ${motionToken.easing.ease}, border-color ${motionToken.duration.button} ${motionToken.easing.ease}, background-color ${motionToken.duration.button} ${motionToken.easing.ease}`,
  };

  const closeButton = (floating: boolean) => (
    <button
      ref={closeButtonRef}
      type="button"
      onClick={handleClose}
      aria-label={closeDisabled ? closeDisabledLabel : "Close"}
      title={closeDisabled ? closeDisabledLabel : "Close"}
      disabled={closeDisabled}
      style={
        floating
          ? {
              ...closeButtonStyle,
              position: "absolute",
              top: spacing.sm,
              right: spacing.sm,
              zIndex: 10,
            }
          : closeButtonStyle
      }
      onMouseEnter={(e) => {
        if (!closeDisabled) {
          e.currentTarget.style.transform = "scale(1.05)";
          e.currentTarget.style.borderColor = colors.accent;
        }
      }}
      onMouseLeave={(e) => {
        if (!closeDisabled) {
          e.currentTarget.style.transform = "scale(1)";
          e.currentTarget.style.borderColor = `${colors.borderSecondary}45`;
        }
      }}
      onMouseDown={(e) => {
        if (!closeDisabled) e.currentTarget.style.transform = "scale(0.95)";
      }}
      onMouseUp={(e) => {
        if (!closeDisabled) e.currentTarget.style.transform = "scale(1.05)";
      }}
    >
      <svg
        width={20}
        height={20}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M6 18L18 6M6 6l12 12"
        />
      </svg>
    </button>
  );

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          key="minigame-modal-overlay"
          variants={backdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{
            ...getModalOverlayStyle("rgba(10, 6, 14, 0.64)", overlayAlign, 0),
            zIndex: zIndex.modal + 100,
            width: "100%",
            minWidth: "100%",
            maxWidth: "100%",
            minHeight: "100dvh",
            paddingLeft: "env(safe-area-inset-left, 0px)",
            paddingRight: "env(safe-area-inset-right, 0px)",
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
            boxSizing: "border-box",
            pointerEvents: isOpen ? "auto" : "none",
            backgroundImage:
              "radial-gradient(circle at top, rgba(255, 150, 197, 0.14), transparent 30%), radial-gradient(circle at bottom, rgba(149, 220, 255, 0.1), transparent 28%)",
            WebkitBackdropFilter: "blur(10px)",
            backdropFilter: "blur(10px)",
          }}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          <button
            type="button"
            onClick={closeDisabled ? undefined : handleClose}
            aria-label={closeDisabled ? closeDisabledLabel : "Close dialog"}
            disabled={closeDisabled}
            tabIndex={-1}
            style={{
              position: "absolute",
              inset: 0,
              border: "none",
              padding: 0,
              margin: 0,
              background: "transparent",
              cursor: closeDisabled ? "default" : "pointer",
            }}
          />
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            data-motion-effect={
              shouldReduceMotion ? "reduced" : "crt-flicker scale-pop"
            }
            className="minigame-modal-surface"
            style={
              isUnstyled
                ? {
                    ...surfaceStyles,
                    background: "transparent",
                    border: "none",
                    boxShadow: "none",
                    backdropFilter: "none",
                    WebkitBackdropFilter: "none",
                    overflow: "visible",
                    scrollbarWidth: "none",
                    transformOrigin: "center center",
                  }
                : {
                    ...surfaceStyles,
                    transformOrigin: isMobileShell
                      ? "center bottom"
                      : "center center",
                  }
            }
          >
            {!shouldReduceMotion && !isUnstyled ? (
              <motion.div
                aria-hidden="true"
                variants={crtScanlineSweepVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  zIndex: 20,
                  background:
                    "linear-gradient(180deg, transparent 0%, rgba(255, 190, 232, 0.14) 38%, rgba(155, 228, 255, 0.24) 50%, rgba(255, 190, 232, 0.12) 62%, transparent 100%)",
                  mixBlendMode: "screen",
                }}
              />
            ) : null}

            {title ? (
              <div
                data-swipe-handle=""
                style={{
                  flex: "0 0 auto",
                  display: "flex",
                  gap: spacing.md,
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: isPhoneLandscape
                    ? `${spacing.sm} ${spacing.md}`
                    : `${spacing.md} ${spacing.lg}`,
                  borderBottom: `1px solid ${colors.borderSecondary}30`,
                  minHeight: isPhoneLandscape ? 44 : 48,
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 100%)",
                }}
              >
                <div
                  style={{
                    minWidth: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.15rem",
                  }}
                >
                  <span
                    style={{
                      fontFamily: typography.fontFamilyValue.body,
                      fontSize: typography.fontSize.xs,
                      letterSpacing: "0.14em",
                      textTransform: "uppercase",
                      color: "rgba(255, 220, 235, 0.68)",
                    }}
                  >
                    {dialogEyebrow}
                  </span>
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: typography.fontFamilyValue.heading,
                      fontSize: typography.fontSize.lg,
                      color: "rgba(255, 245, 249, 0.95)",
                      letterSpacing: typography.letterSpacing.eyebrow,
                      textShadow: shadows.textGlow,
                    }}
                  >
                    {title}
                  </h2>
                </div>
                {closeButton(false)}
              </div>
            ) : (
              closeButton(true)
            )}

            <div
              className="minigame-modal-content"
              style={
                isUnstyled
                  ? {
                      position: "relative",
                      flex: 1,
                      minHeight: 0,
                      display: "flex",
                      flexDirection: "column",
                      overflow: "visible",
                    }
                  : {
                      position: "relative",
                      flex: 1,
                      minHeight: 0,
                      display: "flex",
                      flexDirection: "column",
                      overflowY: "auto",
                      overscrollBehavior: "contain",
                      WebkitOverflowScrolling: "touch",
                      scrollbarGutter: "stable both-edges",
                    }
              }
            >
              {children}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
};

// ─── Modal & useModalBase ─────────────────────────────────────────────────────

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  dialogEyebrow?: string;
  title?: ReactNode;
  children: ReactNode;
  ariaLabel?: string;
  closeDisabled?: boolean;
  closeDisabledLabel?: string;
  variant?: "centered" | "bottom-sheet" | string;
  maxWidth?: number | string;
  maxHeight?: number | string;
}

export const Modal: FC<ModalProps> = ({
  isOpen,
  onClose,
  dialogEyebrow,
  title,
  children,
  ariaLabel,
  closeDisabled = false,
  closeDisabledLabel = "Action in progress",
  variant: _variant,
  maxWidth = 520,
  maxHeight,
}) => {
  const modalRef = React.useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = React.useRef<HTMLElement | null>(null);
  const isMobileShell = useMediaQuery(mediaBreakpoints.mobile);
  const isPhoneLandscape = useMediaQuery(mediaBreakpoints.phoneLandscape);

  useSwipeToDismiss({
    ref: modalRef,
    isOpen,
    disabled: closeDisabled,
    onDismiss: onClose,
  });

  React.useEffect(() => {
    if (isOpen) {
      previouslyFocusedRef.current =
        document.activeElement as HTMLElement | null;
      const timer = setTimeout(() => modalRef.current?.focus(), 50);
      return () => {
        clearTimeout(timer);
        previouslyFocusedRef.current?.focus();
      };
    }
    return undefined;
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !closeDisabled) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        trapFocusOnTab(e, modalRef.current);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, closeDisabled, onClose]);

  if (!isOpen) return null;

  const mobileViewportMaxHeight = `calc(${isPhoneLandscape ? "95dvh" : "92dvh"} - env(safe-area-inset-bottom, 0px))`;
  const resolvedMaxHeight = isMobileShell
    ? typeof maxHeight === "number"
      ? `min(${maxHeight}px, ${mobileViewportMaxHeight})`
      : maxHeight ?? mobileViewportMaxHeight
    : typeof maxHeight === "number"
      ? `${maxHeight}px`
      : maxHeight;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || (typeof title === "string" ? title : "Dialog")}
      className={`fixed inset-0 z-[9999] flex justify-center bg-black/70 backdrop-blur-sm animate-fade-in ${
        isMobileShell ? "items-end p-0" : "items-center p-4"
      }`}
    >
      <button
        type="button"
        className="fixed inset-0 w-full h-full bg-transparent border-0 p-0 cursor-default"
        onClick={closeDisabled ? undefined : onClose}
        disabled={closeDisabled}
        aria-label={
          closeDisabled ? closeDisabledLabel : "Close dialog backdrop"
        }
        tabIndex={-1}
      />
      <div
        ref={modalRef}
        tabIndex={-1}
        className={`relative z-10 w-full bg-[#0b101b] border border-white/10 shadow-2xl overscroll-contain ${
          isMobileShell
            ? "rounded-t-2xl rounded-b-none border-b-0 overflow-y-auto p-5"
            : "rounded-2xl overflow-hidden p-6"
        }`}
        style={{
          maxWidth: typeof maxWidth === "number" ? `${maxWidth}px` : maxWidth,
          maxHeight: resolvedMaxHeight,
          paddingBottom: isMobileShell
            ? "calc(1.25rem + env(safe-area-inset-bottom, 0px))"
            : undefined,
        }}
      >
        {(title || dialogEyebrow) && (
          <div
            data-swipe-handle=""
            className="flex items-center justify-between pb-4 border-b border-white/10 mb-4"
          >
            <div className="flex flex-col gap-0.5">
              {dialogEyebrow && (
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55">
                  {dialogEyebrow}
                </span>
              )}
              {title && (
                <h2 className="text-lg font-bold text-white tracking-wide">
                  {title}
                </h2>
              )}
            </div>
            <button
              type="button"
              onClick={closeDisabled ? undefined : onClose}
              disabled={closeDisabled}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full text-white/60 hover:text-white transition p-1 disabled:opacity-40"
              aria-label={closeDisabled ? closeDisabledLabel : "Close dialog"}
            >
              ✕
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
};

export interface UseModalBaseResult {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  dialogRef: React.RefObject<HTMLDivElement | null>;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  playPop: () => void;
}

export const useModalBase = (
  isOpen = false,
  onClose?: () => void,
): UseModalBaseResult => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const { playPop } = useAudio();

  const handleClose = useCallback(() => {
    playPop();
    onClose?.();
  }, [playPop, onClose]);

  return {
    isOpen,
    open: () => {},
    close: handleClose,
    dialogRef,
    closeButtonRef,
    playPop,
  };
};
