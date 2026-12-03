import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import { hashPassword, verifyPassword, randomBytes, encodeBase32, decodeBase32, totpCode, verifyTotp, matchingTotpStep, encryptSecret, decryptSecret, hasPermission } from "../cloudflare/auth-core.mjs";

test("PBKDF2 password hashes verify only the correct password", async () => {
  const stored = await hashPassword("Prasad-Secure-Password-2026!");
  assert.equal(stored.iterations, 210000);
  assert.equal(await verifyPassword("Prasad-Secure-Password-2026!", stored), true);
  assert.equal(await verifyPassword("wrong-password", stored), false);
  assert.equal(await verifyPassword("Prasad-Secure-Password-2026!", { ...stored, hash: "invalid" }), false);
});
test("password hashing rejects weak parameters and short passwords", async () => {
  await assert.rejects(() => hashPassword("short"));
  await assert.rejects(() => hashPassword("valid-password-123", randomBytes(16), 1000));
});
test("base32 encoding and decoding round-trip", () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5, 250, 251]);
  assert.deepEqual(decodeBase32(encodeBase32(bytes)), bytes);
});
test("TOTP follows RFC 6238 time-step calculation", async () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  assert.equal(await totpCode(secret, 59000, 30, 8), "94287082");
  const six = await totpCode(secret, 59000);
  assert.equal(await verifyTotp(secret, six, 59000), true);
  assert.equal(await verifyTotp(secret, "000000", 59000), false);
});
test("MFA secrets are encrypted and authenticated with AES-GCM", async () => {
  const key = randomBytes(32), secret = "BASE32-MFA-SECRET";
  const encrypted = await encryptSecret(secret, key);
  assert.notEqual(encrypted, secret);
  assert.equal(await decryptSecret(encrypted, key), secret);
  const wrong = randomBytes(32);
  await assert.rejects(() => decryptSecret(encrypted, wrong));
});
test("role permissions are deny-by-default and owner-only wildcard", () => {
  assert.equal(hasPermission("owner", {}, "finance.write"), true);
  assert.equal(hasPermission("worker", {}, "finance.read"), false);
  assert.equal(hasPermission("ca", {}, "gst.read"), true);
  assert.equal(hasPermission("ca", {}, "payments.write"), false);
  assert.equal(hasPermission("manager", {}, "inventory.write"), true);
  assert.equal(hasPermission("manager", {}, "finance.read"), false);
  assert.equal(hasPermission("manager", { "inventory.write": false }, "inventory.write"), false);
  assert.equal(hasPermission("worker", { "inventory.read": true }, "inventory.read"), true);
});

test('TOTP matched-step helper exposes the one-time counter for replay prevention', async () => {const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';const code=await totpCode(secret,59000);assert.equal(await matchingTotpStep(secret,code,59000),1);assert.equal(await matchingTotpStep(secret,'000000',59000),null);});
