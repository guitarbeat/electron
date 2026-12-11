import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { toWebRequest, type NodeLikeRequest } from "./nodeBridge.js";

test("toWebRequest preserves an unencrypted local request protocol", async () => {
  const request = await toWebRequest({
    method: "POST",
    url: "/api/session/profile",
    headers: {
      host: "127.0.0.1:3000",
      origin: "http://127.0.0.1:3000",
    },
    socket: { encrypted: false },
  });

  assert.equal(request.url, "http://127.0.0.1:3000/api/session/profile");
  assert.equal(request.headers.get("origin"), "http://127.0.0.1:3000");
});

test("toWebRequest trusts the deployment proxy protocol when supplied", async () => {
  const request = await toWebRequest({
    method: "GET",
    url: "/api/session",
    headers: {
      host: "internal:3000",
      "x-forwarded-host": "electron.alw.lol",
      "x-forwarded-proto": "https",
    },
    socket: { encrypted: false },
  });

  assert.equal(request.url, "https://electron.alw.lol/api/session");
});

test("toWebRequest preserves pre-parsed object body on already-ended streams", async () => {
  const request = await toWebRequest({
    method: "POST",
    url: "/api/session/profile",
    headers: { host: "example.com" },
    body: { user: "Aaron" },
    readableEnded: true,
    on() {
      throw new Error("should not attach stream listeners when body is pre-parsed");
    },
  });

  assert.deepEqual(await request.json(), { user: "Aaron" });
});

test("toWebRequest resolves undefined body on ended POST stream without hanging", async () => {
  const request = await toWebRequest({
    method: "POST",
    url: "/api/session/profile",
    headers: { host: "example.com" },
    readableEnded: true,
    on() {
      throw new Error("should not attach stream listeners when stream already ended");
    },
  });

  assert.equal(await request.text(), "");
});

test("toWebRequest reads JSON body from a prototype-based Readable stream and applies extraHeaders", async () => {
  const stream = Readable.from([
    Buffer.from(JSON.stringify({ user: "Aaron", pin: "1234" })),
  ]) as unknown as NodeLikeRequest;
  stream.method = "POST";
  stream.url = "/api/session/profile";
  stream.headers = {
    host: "127.0.0.1:3000",
    "content-type": "application/json",
  };
  stream.socket = { encrypted: false };

  const request = await toWebRequest(stream, {
    "x-request-id": "req_stream_test",
  });

  assert.equal(request.headers.get("x-request-id"), "req_stream_test");
  assert.deepEqual(await request.json(), { user: "Aaron", pin: "1234" });
});


