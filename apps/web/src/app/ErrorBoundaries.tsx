import React, { Component, Suspense, type ReactNode } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Database,
  Lock,
  RefreshCw,
  Trash2,
  WifiOff,
} from "lucide-react";
import {
  copyTextToClipboard,
  formatDiagnosticReport,
  getErrorMessage,
  recordClientError,
} from "../utils/index.ts";
import { logger } from "../services/logger.ts";
import { dismissBootSplash } from "./appRuntime.ts";


export interface GlobalErrorBoundaryProps {
  children: ReactNode;
  moduleName?: string;
  fallbackTitle?: string;
  fallbackDescription?: string;
  onReset?: () => void;
}

export interface GlobalErrorBoundaryState {
  hasError: boolean;
  error: unknown;
  errorInfo: React.ErrorInfo | null;
  errorTime: string | null;
  copiedDump: boolean;
  retryCount: number;
}

/**
 * Robust Global Error Boundary featuring a Y2K cyber-retro diagnostic
 * display ('font-retro' style) when sub-components crash, logging comprehensive
 * component stack traces and diagnostic context to the centralized logger.
 */
export class GlobalErrorBoundary extends Component<
  GlobalErrorBoundaryProps,
  GlobalErrorBoundaryState
> {
  private copyTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor(props: GlobalErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      errorTime: null,
      copiedDump: false,
      retryCount: 0,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<GlobalErrorBoundaryState> {
    return {
      hasError: true,
      error,
      errorTime: new Date().toISOString(),
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    dismissBootSplash();
    const moduleName = this.props.moduleName || "WorkspaceShellModule";
    const componentStack = errorInfo.componentStack ?? "";

    this.setState({ errorInfo });

    // Log critical crash and component stack traces directly to centralized logger
    void logger.logCriticalError(error, {
      module: moduleName,
      componentStack,
      boundary: "GlobalErrorBoundary",
      retryCount: this.state.retryCount,
      extra: {
        fallbackTitle: this.props.fallbackTitle,
        fallbackDescription: this.props.fallbackDescription,
      },
    });
  }

  componentWillUnmount(): void {
    if (this.copyTimeout) {
      clearTimeout(this.copyTimeout);
    }
  }

  private handleReboot = (): void => {
    if (this.props.onReset) {
      try {
        this.props.onReset();
      } catch (err) {
        console.warn("[GlobalErrorBoundary] onReset error:", err);
      }
    }

    this.setState((prev) => ({
      hasError: false,
      error: null,
      errorInfo: null,
      errorTime: null,
      copiedDump: false,
      retryCount: prev.retryCount + 1,
    }));
  };

  private handleReloadSystem = (): void => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  private handleCopyDump = async (): Promise<void> => {
    const moduleName = this.props.moduleName || "WorkspaceShellModule";
    const report = formatDiagnosticReport(this.state.error, {
      componentStack: this.state.errorInfo?.componentStack,
      context: {
        theme: "Y2K_DIAGNOSTIC_CORE_DUMP",
        module: moduleName,
        retryCount: this.state.retryCount,
        crashTime: this.state.errorTime,
      },
    });

    try {
      await copyTextToClipboard(report);
      this.setState({ copiedDump: true });
      if (this.copyTimeout) clearTimeout(this.copyTimeout);
      this.copyTimeout = setTimeout(() => {
        this.setState({ copiedDump: false });
      }, 3000);
    } catch (err) {
      console.warn("[GlobalErrorBoundary] Failed to copy core dump to clipboard:", err);
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const moduleName = this.props.moduleName || "CORE_SUBSYSTEM";
    const errorMessage = getErrorMessage(
      this.state.error,
      "AN UNEXPECTED Y2K KERNEL FAULT HAS OCCURRED IN THIS COMPONENT.",
    );
    const stackTrace =
      this.state.error instanceof Error
        ? this.state.error.stack
        : String(this.state.error || "NO_STACK_AVAILABLE");
    const componentStack = this.state.errorInfo?.componentStack;

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="y2k-error-boundary-container font-retro"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          minHeight: "18rem",
          width: "100%",
          boxSizing: "border-box",
          fontFamily: "var(--font-retro, 'Plus Jakarta Sans', system-ui, sans-serif)",
        }}
      >
        {/* Y2K Retro Window Shell */}
        <div
          className="y2k-error-window font-retro"
          style={{
            maxWidth: "44rem",
            width: "100%",
            backgroundColor: "#050814",
            border: "2px solid #00f0ff",
            boxShadow:
              "0 0 0 1px #002244, 4px 4px 0px 0px rgba(0, 240, 255, 0.4), 0 20px 50px rgba(0, 0, 0, 0.8)",
            borderRadius: "4px",
            overflow: "hidden",
            color: "#d0f0fd",
            fontFamily: "var(--font-retro, 'Plus Jakarta Sans', system-ui, sans-serif)",
          }}
        >
          {/* Y2K Retro Window Title Bar */}
          <div
            className="y2k-title-bar"
            style={{
              background: "linear-gradient(90deg, #0033aa 0%, #0066cc 60%, #00f0ff 100%)",
              padding: "6px 10px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "2px solid #00f0ff",
              color: "#ffffff",
              fontWeight: 700,
              fontSize: "0.82rem",
              letterSpacing: "0.05em",
              userSelect: "none",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "1rem" }}>💾</span>
              <span style={{ textTransform: "uppercase" }}>
                SYSTEM_EXCEPTION // {moduleName}
              </span>
            </div>
            <div style={{ display: "flex", gap: "4px" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "18px",
                  height: "18px",
                  backgroundColor: "#0a1e3f",
                  border: "1px solid #ffffff",
                  fontSize: "10px",
                  fontWeight: 900,
                  color: "#ffffff",
                  lineHeight: 1,
                  boxShadow: "inset 1px 1px 0 #3b82f6",
                }}
              >
                _
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "18px",
                  height: "18px",
                  backgroundColor: "#0a1e3f",
                  border: "1px solid #ffffff",
                  fontSize: "10px",
                  fontWeight: 900,
                  color: "#ffffff",
                  lineHeight: 1,
                  boxShadow: "inset 1px 1px 0 #3b82f6",
                }}
              >
                □
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "18px",
                  height: "18px",
                  backgroundColor: "#ff0055",
                  border: "1px solid #ffffff",
                  fontSize: "10px",
                  fontWeight: 900,
                  color: "#ffffff",
                  lineHeight: 1,
                }}
              >
                ✕
              </span>
            </div>
          </div>

          {/* Window Body */}
          <div style={{ padding: "1.25rem 1.25rem 1.5rem" }}>
            {/* Banner Alert Header */}
            <div
              style={{
                backgroundColor: "rgba(255, 0, 85, 0.12)",
                border: "1px solid #ff0055",
                padding: "0.75rem 1rem",
                borderRadius: "2px",
                marginBottom: "1rem",
                display: "flex",
                alignItems: "flex-start",
                gap: "10px",
              }}
            >
              <span style={{ fontSize: "1.35rem", lineHeight: 1 }}>⚠️</span>
              <div>
                <div
                  style={{
                    color: "#ff3366",
                    fontWeight: 700,
                    fontSize: "0.95rem",
                    letterSpacing: "0.03em",
                    marginBottom: "2px",
                  }}
                >
                  {this.props.fallbackTitle || "FATAL CRASH: MODULE FAULT 0xY2K"}
                </div>
                <div style={{ fontSize: "0.78rem", color: "#fca5a5", lineHeight: 1.4 }}>
                  {this.props.fallbackDescription ||
                    "A critical component crashed during runtime. Safe failure protocol is engaged."}
                </div>
              </div>
            </div>

            {/* Error Metadata Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                gap: "8px",
                marginBottom: "1rem",
                fontSize: "0.75rem",
                backgroundColor: "#02040a",
                padding: "0.6rem 0.75rem",
                border: "1px solid rgba(0, 240, 255, 0.25)",
              }}
            >
              <div>
                <span style={{ color: "#00f0ff", fontWeight: 700 }}>MODULE:</span> {moduleName}
              </div>
              <div>
                <span style={{ color: "#00f0ff", fontWeight: 700 }}>TIMESTAMP:</span>{" "}
                {this.state.errorTime ? this.state.errorTime.slice(11, 19) : "N/A"}
              </div>
              <div>
                <span style={{ color: "#00f0ff", fontWeight: 700 }}>RETRIES:</span> {this.state.retryCount}
              </div>
            </div>

            {/* Raw Error Message */}
            <div
              style={{
                backgroundColor: "#080c1d",
                border: "1px solid rgba(0, 240, 255, 0.4)",
                padding: "0.75rem",
                marginBottom: "1rem",
                fontSize: "0.8rem",
                color: "#38bdf8",
                wordBreak: "break-word",
                lineHeight: 1.45,
              }}
            >
              <span style={{ color: "#f43f5e", fontWeight: 700 }}>ERROR: </span>
              {errorMessage}
            </div>

            {/* Collapsible Stack / Core Dump with Component Tree */}
            <details
              style={{
                marginBottom: "1.25rem",
                backgroundColor: "#030611",
                border: "1px solid rgba(148, 163, 184, 0.2)",
                padding: "0.5rem 0.75rem",
                borderRadius: "2px",
              }}
            >
              <summary
                style={{
                  cursor: "pointer",
                  fontSize: "0.76rem",
                  fontWeight: 600,
                  color: "#94a3b8",
                  userSelect: "none",
                  outline: "none",
                }}
              >
                [+] VIEW SYSTEM CORE DUMP & COMPONENT STACK
              </summary>
              <pre
                style={{
                  margin: "0.6rem 0 0",
                  padding: "0.6rem",
                  backgroundColor: "#000000",
                  border: "1px dashed #334155",
                  fontSize: "0.68rem",
                  color: "#4ade80",
                  lineHeight: 1.4,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-all",
                  maxHeight: "11rem",
                  overflowY: "auto",
                  fontFamily: "'Courier New', Courier, monospace, ui-monospace",
                }}
              >
                {stackTrace}
                {componentStack && (
                  <>
                    {"\n\n--- REACT COMPONENT TREE ---\n"}
                    {componentStack.trim()}
                  </>
                )}
              </pre>
            </details>

            {/* Y2K Retro Action Buttons */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0.6rem",
                justifyContent: "flex-end",
              }}
            >
              <button
                type="button"
                onClick={this.handleCopyDump}
                style={{
                  padding: "6px 14px",
                  fontSize: "0.78rem",
                  fontFamily: "var(--font-retro, 'Plus Jakarta Sans', system-ui, sans-serif)",
                  fontWeight: 700,
                  backgroundColor: "#0f172a",
                  color: this.state.copiedDump ? "#4ade80" : "#94a3b8",
                  border: "2px solid #334155",
                  boxShadow: "inset 1px 1px 0 #475569, inset -1px -1px 0 #020617",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                <span>{this.state.copiedDump ? "✓ COPIED DUMP" : "📋 COPY DUMP"}</span>
              </button>

              <button
                type="button"
                onClick={this.handleReboot}
                style={{
                  padding: "6px 14px",
                  fontSize: "0.78rem",
                  fontFamily: "var(--font-retro, 'Plus Jakarta Sans', system-ui, sans-serif)",
                  fontWeight: 700,
                  backgroundColor: "#0284c7",
                  color: "#ffffff",
                  border: "2px solid #38bdf8",
                  boxShadow: "inset 1px 1px 0 #7dd3fc, inset -1px -1px 0 #0369a1",
                  cursor: "pointer",
                }}
              >
                ⚡ REBOOT MODULE
              </button>

              <button
                type="button"
                onClick={this.handleReloadSystem}
                style={{
                  padding: "6px 14px",
                  fontSize: "0.78rem",
                  fontFamily: "var(--font-retro, 'Plus Jakarta Sans', system-ui, sans-serif)",
                  fontWeight: 700,
                  backgroundColor: "#ff0055",
                  color: "#ffffff",
                  border: "2px solid #ff4d88",
                  boxShadow: "inset 1px 1px 0 #ff80aa, inset -1px -1px 0 #990033",
                  cursor: "pointer",
                }}
              >
                🔄 RESTART APP
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

// ============================================================================
// AppSuspenseFallback Component
// ============================================================================

interface AppSuspenseFallbackProps {
  label?: string;
}

/**
 * Visible placeholder for lazy-loaded UI boundaries (replaces null Suspense fallbacks).
 */
export const AppSuspenseFallback: React.FC<AppSuspenseFallbackProps> = ({
  label = "Loading",
}) => (
  <div
    className="app-suspense-fallback"
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <span className="app-suspense-fallback-bar" aria-hidden="true" />
  </div>
);

// ============================================================================
// LazyBoundary Component
// ============================================================================

interface LazyBoundaryProps {
  children: ReactNode;
  label?: string;
}

export const LazyBoundary: React.FC<LazyBoundaryProps> = ({
  children,
  label,
}) => (
  <GlobalErrorBoundary
    moduleName={label || "LazyModule"}
    fallbackTitle="MODULE LOAD FAULT"
    fallbackDescription="This panel failed to load or encountered a runtime error. You can reboot just this module without leaving the app."
  >
    <Suspense fallback={<AppSuspenseFallback label={label} />}>
      {children}
    </Suspense>
  </GlobalErrorBoundary>
);

// ============================================================================
// WorkspaceErrorBoundary Component
// ============================================================================

interface Props {
  children: React.ReactNode;
  resetKey?: string | number;
}

interface State {
  hasError: boolean;
  errorMessage: string | null;
  errorStack: string | null;
  componentStack: string | null;
  errorObject: unknown;
  copiedReport: boolean;
}

/**
 * Error boundary wrapping the lazy-loaded workspace shell.
 * Catches module-fetch failures and React render errors so the app
 * shows a recoverable fallback with rich diagnostics instead of a blank screen.
 */
export class WorkspaceErrorBoundary extends React.Component<Props, State> {
  private copyTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: null,
      errorStack: null,
      componentStack: null,
      errorObject: null,
      copiedReport: false,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const message = getErrorMessage(error, "An unexpected workspace error occurred.");
    const stack = error instanceof Error ? (error.stack ?? null) : null;
    return {
      hasError: true,
      errorMessage: message,
      errorStack: stack,
      errorObject: error,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    dismissBootSplash();
    const compStack = info.componentStack ?? null;
    this.setState({ componentStack: compStack });

    recordClientError(error, { context: "WorkspaceErrorBoundary" }, compStack ?? undefined);

    if (import.meta.env.DEV) {
      console.error("[WorkspaceErrorBoundary] caught error:", error, info);
    }
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.handleRetry();
    }
  }

  componentWillUnmount() {
    if (this.copyTimeout) {
      clearTimeout(this.copyTimeout);
    }
  }

  private handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  private handleRetry = () => {
    this.setState({
      hasError: false,
      errorMessage: null,
      errorStack: null,
      componentStack: null,
      errorObject: null,
      copiedReport: false,
    });
  };

  private handleClearCacheAndReload = () => {
    try {
      if (typeof window !== "undefined") {
        // Clear workspace scope storage caches
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (
            key &&
            (key.startsWith("movienight_") ||
              key.startsWith("movieList.") ||
              key.startsWith("workspace_"))
          ) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      }
    } catch {
      // Ignore cleanup error
    }
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  private handleCopyErrorReport = async () => {
    const report = formatDiagnosticReport(
      this.state.errorObject || this.state.errorMessage,
      { componentStack: this.state.componentStack },
    );

    try {
      await copyTextToClipboard(report);
      this.setState({ copiedReport: true });
      if (this.copyTimeout) clearTimeout(this.copyTimeout);
      this.copyTimeout = setTimeout(() => {
        this.setState({ copiedReport: false });
      }, 3000);
    } catch (err) {
      console.warn("Could not copy error report to clipboard", err);
    }
  };

  private getErrorCategory(): {
    icon: React.ReactNode;
    title: string;
    description: string;
    suggestion: string;
  } {
    const msg = (this.state.errorMessage ?? "").toLowerCase();

    if (
      msg.includes("failed to fetch") ||
      msg.includes("dynamically imported") ||
      msg.includes("loading chunk") ||
      msg.includes("module")
    ) {
      return {
        icon: (
          <RefreshCw
            size={36}
            strokeWidth={1.8}
            style={{ color: "var(--color-accent, #38bdf8)" }}
          />
        ),
        title: "Connection interrupted",
        description: "A part of the app couldn't be loaded from the server.",
        suggestion:
          "This usually happens after an application update or on a momentary disconnection. Reloading will fetch the latest assets.",
      };
    }

    if (
      msg.includes("neon") ||
      msg.includes("postgres") ||
      msg.includes("database_url") ||
      msg.includes("500") ||
      msg.includes("database")
    ) {
      return {
        icon: (
          <Database
            size={36}
            strokeWidth={1.8}
            style={{ color: "var(--color-accent, #38bdf8)" }}
          />
        ),
        title: "Database sync issue",
        description: "The shared database could not complete the operation.",
        suggestion:
          "Your local state remains preserved. Check connection credentials or retry sync.",
      };
    }

    if (
      msg.includes("network") ||
      msg.includes("offline") ||
      msg.includes("timeout")
    ) {
      return {
        icon: (
          <WifiOff
            size={36}
            strokeWidth={1.8}
            style={{ color: "var(--color-accent, #38bdf8)" }}
          />
        ),
        title: "Network issue",
        description: "The app couldn't reach the server.",
        suggestion: "Check your internet connection and try again.",
      };
    }

    if (
      msg.includes("permission") ||
      msg.includes("unauthorized") ||
      msg.includes("403") ||
      msg.includes("401")
    ) {
      return {
        icon: (
          <Lock
            size={36}
            strokeWidth={1.8}
            style={{ color: "var(--color-accent, #38bdf8)" }}
          />
        ),
        title: "Access denied",
        description: "You don't have permission to view this content.",
        suggestion: "Try signing in again or switching profiles.",
      };
    }

    return {
      icon: (
        <AlertCircle
          size={36}
          strokeWidth={1.8}
          style={{ color: "var(--color-accent, #38bdf8)" }}
        />
      ),
      title: "Something went wrong",
      description:
        "The workspace encountered an unexpected error during rendering.",
      suggestion: "Try again, or reload the page if the problem persists.",
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { icon, title, description, suggestion } = this.getErrorCategory();
    const isNetworkError =
      this.state.errorMessage?.toLowerCase().includes("failed to fetch") ||
      this.state.errorMessage?.toLowerCase().includes("dynamically imported");

    return (
      <main
        id="main-content"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          minHeight: "60vh",
        }}
      >
        <div
          style={{
            maxWidth: "36rem",
            width: "100%",
            textAlign: "center",
            padding: "2.5rem 2rem",
            borderRadius: "1rem",
            border:
              "1px solid var(--color-border-subtle, rgba(148,163,200,0.12))",
            background: "var(--color-surface-1, rgba(12,18,42,0.92))",
            boxShadow: "0 16px 48px rgba(0,0,0,0.45)",
          }}
        >
          {/* Icon */}
          <div
            aria-hidden="true"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: "1rem",
            }}
          >
            {icon}
          </div>

          {/* Title */}
          <h2
            style={{
              margin: "0 0 0.5rem",
              fontFamily: "var(--font-body, system-ui, sans-serif)",
              fontSize: "1.35rem",
              fontWeight: 700,
              color: "var(--color-text-primary, #f0f4ff)",
              letterSpacing: "-0.01em",
            }}
          >
            {title}
          </h2>

          {/* Description */}
          <p
            style={{
              margin: "0 0 0.5rem",
              fontFamily: "var(--font-body, system-ui, sans-serif)",
              fontSize: "0.92rem",
              lineHeight: 1.5,
              color: "var(--color-text-secondary, #94a3b8)",
            }}
          >
            {description}
          </p>

          {/* Suggestion */}
          <p
            style={{
              margin: "0 0 1.5rem",
              fontFamily: "var(--font-body, system-ui, sans-serif)",
              fontSize: "0.82rem",
              lineHeight: 1.5,
              color: "var(--color-text-tertiary, #64748b)",
              fontStyle: "italic",
            }}
          >
            {suggestion}
          </p>

          {/* Error details */}
          {this.state.errorMessage && (
            <details
              style={{
                margin: "0 0 1.5rem",
                textAlign: "left",
                padding: "0.75rem 1rem",
                borderRadius: "0.5rem",
                background: "rgba(0,0,0,0.35)",
                border:
                  "1px solid var(--color-border-subtle, rgba(148,163,200,0.12))",
              }}
            >
              <summary
                style={{
                  fontFamily: "var(--font-body, system-ui, sans-serif)",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  color: "var(--color-text-tertiary, #94a3b8)",
                  cursor: "pointer",
                  userSelect: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span>Diagnostics & Error Details</span>
                <span style={{ fontSize: "0.7rem", opacity: 0.7 }}>Click to toggle</span>
              </summary>
              <pre
                style={{
                  margin: "0.75rem 0 0",
                  fontFamily: "var(--font-mono, monospace)",
                  fontSize: "0.72rem",
                  lineHeight: 1.45,
                  color: "var(--color-error, #fca5a5)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  maxHeight: "12rem",
                  overflow: "auto",
                }}
              >
                {this.state.errorMessage}
                {this.state.errorStack && (
                  <>
                    {"\n\n--- Stack Trace ---\n"}
                    {this.state.errorStack}
                  </>
                )}
                {this.state.componentStack && (
                  <>
                    {"\n\n--- Component Stack ---\n"}
                    {this.state.componentStack}
                  </>
                )}
              </pre>
            </details>
          )}

          {/* Actions */}
          <div
            style={{
              display: "flex",
              gap: "0.75rem",
              justifyContent: "center",
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            {/* Copy Report button */}
            <button
              type="button"
              onClick={this.handleCopyErrorReport}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.55rem 1rem",
                borderRadius: "0.5rem",
                border:
                  "1px solid var(--color-border, rgba(148,163,200,0.18))",
                background: "rgba(255,255,255,0.04)",
                color: "var(--color-text-secondary, #cbd5e1)",
                fontFamily: "var(--font-body, system-ui, sans-serif)",
                fontSize: "0.82rem",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Copy error report with diagnostic info to clipboard"
            >
              {this.state.copiedReport ? (
                <>
                  <Check size={14} style={{ color: "#4ade80" }} />
                  <span style={{ color: "#4ade80" }}>Report Copied!</span>
                </>
              ) : (
                <>
                  <Copy size={14} />
                  <span>Copy Report</span>
                </>
              )}
            </button>

            {!isNetworkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                style={{
                  padding: "0.55rem 1.25rem",
                  borderRadius: "0.5rem",
                  border:
                    "1px solid var(--color-border, rgba(148,163,200,0.18))",
                  background: "transparent",
                  color: "var(--color-text-primary, #f0f4ff)",
                  fontFamily: "var(--font-body, system-ui, sans-serif)",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Try again
              </button>
            )}

            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.55rem 1rem",
                borderRadius: "0.5rem",
                border:
                  "1px solid var(--color-border, rgba(148,163,200,0.18))",
                background: "transparent",
                color: "var(--color-text-tertiary, #94a3b8)",
                fontFamily: "var(--font-body, system-ui, sans-serif)",
                fontSize: "0.82rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
              title="Clears local cache snapshots in case of corrupted local data and refreshes"
            >
              <Trash2 size={13} />
              <span>Reset cache</span>
            </button>

            <button
              type="button"
              onClick={this.handleReload}
              style={{
                padding: "0.55rem 1.35rem",
                borderRadius: "0.5rem",
                border: "none",
                background: "var(--color-accent, #38bdf8)",
                color: "#0c122a",
                fontFamily: "var(--font-body, system-ui, sans-serif)",
                fontSize: "0.82rem",
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "0 4px 12px rgba(56, 189, 248, 0.25)",
              }}
            >
              Reload page
            </button>
          </div>
        </div>
      </main>
    );
  }
}

export default WorkspaceErrorBoundary;
