import { describe, it } from "node:test";
import assert from "node:assert";
import defaultSessionHandler, { sessionHandler } from "./session.js";
import { buildProfileCookie } from "./_lib/session.js";
import { logger } from "./_lib/logger.js";

describe("sessionHandler", () => {
  it("should reject non-GET requests with 405 Method Not Allowed", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      const req = new Request("http://localhost/api/session", { method });
      const res = await sessionHandler(req);
      assert.strictEqual(res.status, 405);
      assert.strictEqual(res.headers.get("Allow"), "GET");
      const data = await res.json();
      assert.strictEqual(data.error, "Method not allowed.");
    }
  });

  it("should return unauthenticated session state for GET request without cookie", async () => {
    const originalDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const req = new Request("http://localhost/api/session", { method: "GET" });
      const res = await sessionHandler(req);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.hasAccess, false);
      assert.strictEqual(data.currentUser, null);
      assert.deepStrictEqual(data.activeUsers, []);
      assert.deepStrictEqual(data.pinProtectedUsers, []);
      assert.deepStrictEqual(data.usersMissingPins, ["Aaron", "Electra"]);
    } finally {
      if (originalDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDbUrl;
      }
    }
  });

  it("should return authenticated session state for GET request with valid profile cookie", async () => {
    const originalDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const req = new Request("http://localhost/api/session");
      const cookieHeader = buildProfileCookie(req, "Aaron", ["Aaron", "Electra"]);
      const cookieValue = cookieHeader.split(";")[0];

      const authedReq = new Request("http://localhost/api/session", {
        method: "GET",
        headers: { cookie: cookieValue },
      });

      const res = await sessionHandler(authedReq);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.hasAccess, true);
      assert.strictEqual(data.currentUser, "Aaron");
      assert.deepStrictEqual(data.activeUsers, ["Aaron", "Electra"]);
      assert.deepStrictEqual(data.pinProtectedUsers, []);
      assert.deepStrictEqual(data.usersMissingPins, ["Aaron", "Electra"]);
    } finally {
      if (originalDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDbUrl;
      }
    }
  });

  it("should support injected dependencies for session and pin coverage state", async () => {
    const req = new Request("http://localhost/api/session", { method: "GET" });
    const deps = {
      getSessionState: () => ({
        hasAccess: true,
        currentUser: "CustomUser",
        activeUsers: ["CustomUser"],
      }),
      getPinCoverageState: async () => ({
        pinProtectedUsers: ["CustomUser"],
        usersMissingPins: ["OtherUser"],
        pinCoverageComplete: false,
      }),
    };

    const res = await sessionHandler(req, deps);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.hasAccess, true);
    assert.strictEqual(data.currentUser, "CustomUser");
    assert.deepStrictEqual(data.activeUsers, ["CustomUser"]);
    assert.deepStrictEqual(data.pinProtectedUsers, ["CustomUser"]);
    assert.deepStrictEqual(data.usersMissingPins, ["OtherUser"]);
  });

  it("should return 500 with warning when getSessionState throws", async (t) => {
    const loggerErrorMock = t.mock.method(logger, "error", () => {});
    const req = new Request("http://localhost/api/session", { method: "GET" });
    const err = new Error("Session state error");
    const deps = {
      getSessionState: () => {
        throw err;
      },
      getPinCoverageState: async () => ({
        pinProtectedUsers: [],
        usersMissingPins: [],
        pinCoverageComplete: true,
      }),
    };

    const res = await sessionHandler(req, deps);
    assert.strictEqual(res.status, 500);
    const data = await res.json();
    assert.strictEqual(data.hasAccess, false);
    assert.strictEqual(data.currentUser, null);
    assert.deepStrictEqual(data.pinProtectedUsers, []);
    assert.deepStrictEqual(data.usersMissingPins, []);
    assert.strictEqual(data.warning, "Session state is temporarily unavailable.");

    assert.strictEqual(loggerErrorMock.mock.callCount(), 1);
    const firstCall = loggerErrorMock.mock.calls[0];
    assert.strictEqual(firstCall.arguments[0], "Failed to read session state during GET http://localhost/api/session:");
    assert.strictEqual(firstCall.arguments[1], err);
  });

  it("should return 500 with warning when getPinCoverageState rejects", async (t) => {
    const loggerErrorMock = t.mock.method(logger, "error", () => {});
    const req = new Request("http://localhost/api/session", { method: "GET" });
    const err = new Error("DB PIN coverage query error");
    const deps = {
      getSessionState: () => ({
        hasAccess: false,
        currentUser: null,
        activeUsers: [],
      }),
      getPinCoverageState: async () => {
        throw err;
      },
    };

    const res = await sessionHandler(req, deps);
    assert.strictEqual(res.status, 500);
    const data = await res.json();
    assert.strictEqual(data.hasAccess, false);
    assert.strictEqual(data.currentUser, null);
    assert.deepStrictEqual(data.pinProtectedUsers, []);
    assert.deepStrictEqual(data.usersMissingPins, []);
    assert.strictEqual(data.warning, "Session state is temporarily unavailable.");

    assert.strictEqual(loggerErrorMock.mock.callCount(), 1);
    const firstCall = loggerErrorMock.mock.calls[0];
    assert.strictEqual(firstCall.arguments[0], "Failed to read session state during GET http://localhost/api/session:");
    assert.strictEqual(firstCall.arguments[1], err);
  });

  it("should return 500 with warning when getPinCoverageState throws synchronously or throws non-Error value", async (t) => {
    const loggerErrorMock = t.mock.method(logger, "error", () => {});
    const req = new Request("http://localhost/api/session", { method: "GET" });
    const deps = {
      getSessionState: () => ({
        hasAccess: false,
        currentUser: null,
        activeUsers: [],
      }),
      getPinCoverageState: () => {
        throw "String error in PIN coverage";
      },
    };

    const res = await sessionHandler(req, deps);
    assert.strictEqual(res.status, 500);
    const data = await res.json();
    assert.strictEqual(data.hasAccess, false);
    assert.strictEqual(data.currentUser, null);
    assert.deepStrictEqual(data.pinProtectedUsers, []);
    assert.deepStrictEqual(data.usersMissingPins, []);
    assert.strictEqual(data.warning, "Session state is temporarily unavailable.");

    assert.strictEqual(loggerErrorMock.mock.callCount(), 1);
    const firstCall = loggerErrorMock.mock.calls[0];
    assert.strictEqual(firstCall.arguments[0], "Failed to read session state during GET http://localhost/api/session:");
    assert.strictEqual(firstCall.arguments[1], "String error in PIN coverage");
  });

  it("should return 500 status code with warning when error occurs via default web handler", async (t) => {
    const loggerErrorMock = t.mock.method(logger, "error", () => {});
    const baseReq = new Request("http://localhost/api/session", { method: "GET" });
    const failingReq = new Proxy(baseReq, {
      get(target, prop) {
        if (prop === "headers") {
          throw new Error("Internal request error");
        }
        return Reflect.get(target, prop, target);
      },
    });

    const res = await defaultSessionHandler(failingReq);
    assert.strictEqual(res.status, 500);
    const data = await res.json();
    assert.strictEqual(data.hasAccess, false);
    assert.strictEqual(data.currentUser, null);
    assert.deepStrictEqual(data.pinProtectedUsers, []);
    assert.deepStrictEqual(data.usersMissingPins, []);
    assert.strictEqual(
      data.warning,
      "Session state is temporarily unavailable.",
    );

    assert.strictEqual(loggerErrorMock.mock.callCount(), 1);
  });

  it("should return 500 status code with warning when error occurs using default deps", async (t) => {
    const loggerErrorMock = t.mock.method(logger, "error", () => {});
    const baseReq = new Request("http://localhost/api/session", { method: "GET" });
    const failingReq = new Proxy(baseReq, {
      get(target, prop) {
        if (prop === "headers") {
          throw new Error("Internal request error");
        }
        return Reflect.get(target, prop, target);
      },
    });

    const res = await sessionHandler(failingReq);
    assert.strictEqual(res.status, 500);
    const data = await res.json();
    assert.strictEqual(data.hasAccess, false);
    assert.strictEqual(data.currentUser, null);
    assert.deepStrictEqual(data.pinProtectedUsers, []);
    assert.deepStrictEqual(data.usersMissingPins, []);
    assert.strictEqual(
      data.warning,
      "Session state is temporarily unavailable.",
    );

    assert.strictEqual(loggerErrorMock.mock.callCount(), 1);
  });
});
