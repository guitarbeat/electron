/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Toast } from "@/components/ui/Toast";

export type ToastType = "success" | "error" | "info";

export interface ToastInput {
  message: string;
  type: ToastType;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
  onUndo?: () => void;
  persistent?: boolean;
}

export interface ToastContextType {
  showToast: (toast: ToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

interface ToastRecord extends ToastInput {
  id: string;
}

export const ToastContext = createContext<ToastContextType | undefined>(
  undefined,
);

export const ToastViewportContext = createContext<
  (element: HTMLDivElement | null) => void
>(() => {});

export const NavbarToastViewport = () => {
  const registerViewport = useContext(ToastViewportContext);
  return (
    <div
      ref={registerViewport}
      className="navbar-toast-viewport"
      aria-label="Notifications"
    />
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};

const toastId = () => {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  }

  return `toast-${Date.now()}`;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [toastViewport, setToastViewport] = useState<HTMLDivElement | null>(
    null,
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const showToast = useCallback((input: ToastInput) => {
    const id = toastId();
    const actionLabel =
      input.actionLabel || (input.onUndo ? "Undo" : undefined);
    const onAction = input.onAction || input.onUndo;

    setToasts((current) => [
      ...current.slice(-2),
      {
        ...input,
        id,
        actionLabel,
        onAction,
      },
    ]);

    return id;
  }, []);

  const value = useMemo(
    () => ({
      showToast,
      dismissToast,
      clearToasts,
    }),
    [showToast, dismissToast, clearToasts],
  );

  return (
    <ToastContext.Provider value={value}>
      <ToastViewportContext.Provider value={setToastViewport}>
        {children}
        {toastViewport && toasts.length > 0
          ? createPortal(
              <div
                className="navbar-toast-stack"
                aria-live="polite"
                aria-atomic="false"
              >
                {toasts.map((toast) => (
                  <Toast
                    key={toast.id}
                    message={toast.message}
                    type={toast.type}
                    duration={toast.duration}
                    persistent={toast.persistent}
                    onDismiss={() => dismissToast(toast.id)}
                    actionLabel={toast.actionLabel}
                    onAction={toast.onAction}
                  />
                ))}
              </div>,
              toastViewport,
            )
          : null}
      </ToastViewportContext.Provider>
    </ToastContext.Provider>
  );
};
