import assert from "node:assert/strict";
import test from "node:test";
import {
  logger,
  frontendLogger,
  errorLogger,
  loggingService,
  FrontendLogger,
  sendDiagnosticReport,
} from "./logger.ts";

test("logger is a singleton instance matching all aliases", () => {
  assert.strictEqual(logger, frontendLogger);
  assert.strictEqual(logger, errorLogger);
  assert.strictEqual(logger, loggingService);
  assert.strictEqual(logger, FrontendLogger.getInstance());
});

test("logger.logCriticalError logs critical errors with stack trace without throwing", async () => {
  const err = new Error("Simulated critical workspace crash");
  const result = await logger.logCriticalError(err, {
    module: "AppWorkspaceShell",
    componentStack: "in Suspense\n    in AppWorkspaceShell",
    boundary: "GlobalErrorBoundary",
    retryCount: 2,
    extra: { tab: "messages" },
  });

  assert.ok(result);
  assert.strictEqual(typeof result.ok, "boolean");
  assert.strictEqual(typeof result.sentToEndpoint, "boolean");
});

test("logger.logError and logger.captureError forward critical error records", async () => {
  const customError = new TypeError("Invalid tab configuration object");
  const result1 = await logger.logError(customError, {
    module: "AppWorkspaceShell",
  });
  assert.ok(result1);

  const result2 = await logger.captureError("String error message", {
    module: "InlinePanel",
  });
  assert.ok(result2);
});

test("logger.logWarn, logInfo, logDebug output telemetry without throwing", async () => {
  const warnRes = await logger.logWarn("Slow rendering detected", { renderDurationMs: 120 });
  assert.ok(warnRes);
  assert.strictEqual(typeof warnRes.ok, "boolean");

  const infoRes = await logger.logInfo("Active tab transitioned", { activeTab: "movies" });
  assert.ok(infoRes);
  assert.strictEqual(typeof infoRes.ok, "boolean");

  const debugRes = await logger.logDebug("Debug probe active", { probeId: 101 });
  assert.ok(debugRes);
  assert.strictEqual(typeof debugRes.ok, "boolean");
});

test("logger.logMetric and startTimer record performance measurements", async () => {
  const metricRes = await logger.logMetric(
    "shell_initial_render_time",
    42.8,
    "ms",
    { tab: "movies" },
  );
  assert.ok(metricRes);
  assert.strictEqual(typeof metricRes.ok, "boolean");

  const timer = logger.startTimer("tab_switch_latency", { from: "movies", to: "messages" });
  await new Promise((r) => setTimeout(r, 15));
  const elapsed = timer.getElapsedMs();
  assert.ok(elapsed >= 10);

  const duration = await timer.stop({ completed: true });
  assert.ok(duration >= 10);
});

test("logger.trackAsync measures async functions and catches exceptions", async () => {
  const successVal = await logger.trackAsync(
    "load_user_profile",
    async () => {
      await new Promise((r) => setTimeout(r, 10));
      return { id: "user_42", name: "Alice" };
    },
    { role: "admin" },
  );
  assert.deepStrictEqual(successVal, { id: "user_42", name: "Alice" });

  await assert.rejects(
    async () => {
      await logger.trackAsync("failing_async_op", async () => {
        throw new Error("Network timeout during fetch");
      });
    },
    { message: "Network timeout during fetch" },
  );
});

test("logger.formatReport generates formatted diagnostic markdown", () => {
  const err = new Error("Component render fault");
  const report = logger.formatReport(err, {
    componentStack: "in ChildComponent\n    in ParentComponent",
    context: { activeTab: "movies" },
  });

  assert.ok(typeof report === "string");
  assert.ok(report.includes("Component render fault"));
  assert.ok(report.includes("Workspace Crash Diagnostic Report"));
});

test("sendDiagnosticReport handles success, HTTP error, and unreachable backend accurately", async () => {
  const originalFetch = globalThis.fetch;
  const payload = {
    level: "error" as const,
    message: "Test diagnostic send",
    module: "AppWorkspaceShell",
    timestamp: new Date().toISOString(),
    url: "http://localhost:3000/",
    userAgent: "TestRunner",
    viewport: "1920x1080",
  };

  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, id: "diag_test_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    assert.deepStrictEqual(await sendDiagnosticReport(payload), {
      ok: true,
      sentToEndpoint: true,
      id: "diag_test_1",
    });

    globalThis.fetch = (async () =>
      new Response("Server error", { status: 500 })) as typeof fetch;
    assert.deepStrictEqual(await sendDiagnosticReport(payload), {
      ok: false,
      sentToEndpoint: true,
      error: "Diagnostics endpoint responded with HTTP 500",
    });

    globalThis.fetch = (async () => {
      throw new Error("Network down");
    }) as typeof fetch;
    assert.deepStrictEqual(await sendDiagnosticReport(payload), {
      ok: false,
      sentToEndpoint: false,
      error: "Network down",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("logger.initWebVitalsObservability registers paint and LCP observers", () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalPerfObserver = globalThis.PerformanceObserver;
  const observed: Array<Record<string, unknown>> = [];

  class MockPerformanceObserver {
    constructor(_cb: PerformanceObserverCallback) {}
    observe(options: PerformanceObserverInit) {
      observed.push(options as Record<string, unknown>);
    }
    disconnect() {}
  }

  try {
    (globalThis as Record<string, unknown>).window = {
      addEventListener: () => {},
      innerWidth: 1280,
      innerHeight: 720,
    };
    (globalThis as Record<string, unknown>).document = {
      readyState: "loading",
    };
    (globalThis as Record<string, unknown>).PerformanceObserver =
      MockPerformanceObserver;

    const freshLogger = new FrontendLogger();
    freshLogger.initWebVitalsObservability("TestModule");

    assert.deepStrictEqual(observed, [
      { type: "paint", buffered: true },
      { type: "largest-contentful-paint", buffered: true },
    ]);
  } finally {
    (globalThis as Record<string, unknown>).window = originalWindow;
    (globalThis as Record<string, unknown>).document = originalDocument;
    (globalThis as Record<string, unknown>).PerformanceObserver =
      originalPerfObserver;
  }
});
