import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

test("public health endpoint remains available without a database", async () => {
  const response = await worker.fetch(new Request("https://example.test/health"), {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
});
test("authentication routes fail closed when the D1 binding is missing", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/auth/bootstrap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }), {});
  assert.equal(response.status, 503);
});
test("unknown API routes do not disclose internal details", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/not-a-route"), {});
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found" });
});

test("Worker allows only the configured GitHub Pages origin", async () => {
  const env = { APP_ORIGIN: "https://rohanrm18.github.io" };
  const allowed = await worker.fetch(new Request("https://example.test/health", { headers: { origin: env.APP_ORIGIN } }), env);
  assert.equal(allowed.headers.get("access-control-allow-origin"), env.APP_ORIGIN);
  const denied = await worker.fetch(new Request("https://example.test/health", { headers: { origin: "https://evil.example" } }), env);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});
test("Worker handles CORS preflight only for the configured origin", async () => {
  const env = { APP_ORIGIN: "https://rohanrm18.github.io" };
  const allowed = await worker.fetch(new Request("https://example.test/api/auth/login", { method: "OPTIONS", headers: { origin: env.APP_ORIGIN } }), env);
  assert.equal(allowed.status, 204);
  const denied = await worker.fetch(new Request("https://example.test/api/auth/login", { method: "OPTIONS", headers: { origin: "https://evil.example" } }), env);
  assert.equal(denied.status, 403);
});

test("snapshot sync and backup endpoints fail closed without D1", async () => {
  const sync = await worker.fetch(new Request("https://example.test/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }), {});
  assert.equal(sync.status, 503);
  const backups = await worker.fetch(new Request("https://example.test/api/backups", { method: "GET" }), {});
  assert.equal(backups.status, 503);
});
