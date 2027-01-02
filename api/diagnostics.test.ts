import { describe, it } from "node:test";
import assert from "node:assert";
import { diagnosticsHandler, sanitizeDiagnosticContext } from "./diagnostics.js";
import { buildProfileCookie } from "./_lib/session.js";

describe("diagnosticsHandler", () => {
  it("should respond to OPTIONS with 204", async () => {
    const req = new Request("http://localhost/api/diagnostics", { method: "OPTIONS" });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 204);
    assert.strictEqual(res.headers.get("Allow"), "GET, POST, OPTIONS");
  });

  it("should respond to GET with health status", async () => {
    const req = new Request("http://localhost/api/diagnostics", { method: "GET" });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.ok, true);
    assert.strictEqual(data.service, "diagnostics");
    assert.strictEqual(data.status, "healthy");
  });

  it("should reject invalid methods with 405", async () => {
    const req = new Request("http://localhost/api/diagnostics", { method: "DELETE" });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 405);
  });

  it("should accept valid POST diagnostics payload", async () => {
    const req = new Request("http://localhost/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        level: "error",
        message: "Component render exception",
        stack: "Error: Component render exception\n    at Render (App.tsx:10:5)",
        componentStack: "in MovieCard\n    in AppWorkspaceShell",
        module: "AppWorkspaceShell",
        url: "http://localhost:3000/#movies",
      }),
    });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.ok, true);
    assert.ok(typeof data.id === "string" && /^diag_\d+_[0-9a-f]{8}$/.test(data.id));
  });

  it("should reject POST without message field with 400", async () => {
    const req = new Request("http://localhost/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stack: "Error without message",
      }),
    });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 400);
  });

  it("should accept valid performance metric POST payload", async () => {
    const req = new Request("http://localhost/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "metric",
        metricName: "workspace_tab_switch_ms",
        metricValue: 42.5,
        metricUnit: "ms",
        module: "AppWorkspaceShell",
        context: { fromTab: "movies", toTab: "messages" },
      }),
    });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.ok, true);
    assert.match(String(data.id), /^diag_\d+_[0-9a-f]{8}$/);
  });

  it("should accept valid batched performance metrics POST payload", async () => {
    const req = new Request("http://localhost/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        level: "metric",
        metrics: {
          ttfb_ms: 120,
          fcp_ms: 310,
          dom_complete_ms: 450,
        },
        module: "WebVitals",
      }),
    });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.ok, true);
  });

  it("should expose non-secret runtime and capability telemetry on authenticated GET", async () => {
    const cookie = buildProfileCookie(new Request("http://localhost/"), "Aaron").split(";")[0];
    const req = new Request("http://localhost/api/diagnostics", {
      method: "GET",
      headers: { cookie },
    });
    const res = await diagnosticsHandler(req);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.ok, true);
    assert.strictEqual(data.runtime?.nodeVersion, process.version);
    assert.strictEqual(data.runtime?.platform, process.platform);
    assert.strictEqual(typeof data.capabilities?.databaseConfigured, "boolean");
    assert.ok(Array.isArray(data.recentServerIssues));
  });

  it("should sanitize context payloads while redacting sensitive keys", () => {
    const cleaned = sanitizeDiagnosticContext({
      requestId: "req_abc",
      status: 500,
      pin: "1234",
      authorization: "Bearer xyz1234567890",
      nested: {
        databaseUrl: "postgres://u:p@host/db",
        endpoint: "/api/session/profile",
      },
    }) as Record<string, unknown>;

    assert.strictEqual(cleaned.requestId, "req_abc");
    assert.strictEqual(cleaned.status, 500);
    assert.strictEqual(cleaned.pin, "[REDACTED]");
    assert.strictEqual(cleaned.authorization, "[REDACTED]");
    const nested = cleaned.nested as Record<string, unknown>;
    assert.strictEqual(nested.databaseUrl, "[REDACTED]");
    assert.strictEqual(nested.endpoint, "/api/session/profile");
  });
});
