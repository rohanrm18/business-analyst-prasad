const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesToHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const bytesToBase64Url = bytes => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};
const base64UrlToBytes = value => {
  const raw = atob(String(value).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(value).length + 3) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
export function randomBytes(length = 32) {
  if (!Number.isInteger(length) || length < 8 || length > 128) throw new RangeError("Invalid random byte length");
  return crypto.getRandomValues(new Uint8Array(length));
}
export function randomToken(length = 32) { return bytesToBase64Url(randomBytes(length)); }
export async function sha256Hex(value) {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", typeof value === "string" ? encoder.encode(value) : value)));
}
export async function hashPassword(password, salt = randomBytes(16), iterations = 210000) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) throw new TypeError("Password must be 12–256 characters");
  if (!(salt instanceof Uint8Array) || salt.length < 16 || !Number.isInteger(iterations) || iterations < 210000 || iterations > 1000000) throw new TypeError("Invalid password hashing parameters");
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  return { salt: bytesToBase64Url(salt), hash: bytesToBase64Url(new Uint8Array(bits)), iterations };
}
export async function verifyPassword(password, stored) {
  if (!stored || typeof stored.salt !== "string" || typeof stored.hash !== "string") return false;
  try {
    const salt = base64UrlToBytes(stored.salt);
    const actual = await hashPassword(password, salt, Number(stored.iterations));
    const a = base64UrlToBytes(actual.hash), b = base64UrlToBytes(stored.hash);
    if (a.length !== b.length) return false;
    let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  } catch { return false; }
}
const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function decodeBase32(value) {
  const clean = String(value || "").toUpperCase().replace(/=+$/g, "").replace(/\s/g, "");
  let bits = "";
  for (const ch of clean) {
    const index = base32Alphabet.indexOf(ch);
    if (index < 0) throw new TypeError("Invalid base32 secret");
    bits += index.toString(2).padStart(5, "0");
  }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Uint8Array.from(out);
}
export function encodeBase32(bytes) {
  let bits = ""; for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  let out = ""; for (let i = 0; i < bits.length; i += 5) out += base32Alphabet[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}
export async function totpCode(secret, timestamp = Date.now(), step = 30, digits = 6) {
  const keyBytes = typeof secret === "string" ? decodeBase32(secret) : secret;
  const counter = Math.floor(timestamp / 1000 / step);
  const message = new Uint8Array(8);
  let n = BigInt(counter);
  for (let i = 7; i >= 0; i--) { message[i] = Number(n & 255n); n >>= 8n; }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const offset = hmac[hmac.length - 1] & 15;
  const binary = ((hmac[offset] & 127) << 24) | ((hmac[offset + 1] & 255) << 16) | ((hmac[offset + 2] & 255) << 8) | (hmac[offset + 3] & 255);
  return String(binary % (10 ** digits)).padStart(digits, "0");
}
export async function matchingTotpStep(secret, code, timestamp = Date.now(), window = 1) {
  if (!/^\d{6}$/.test(String(code || ""))) return null;
  const current = Math.floor(timestamp / 30000);
  for (let offset = -window; offset <= window; offset++) {
    const expected = await totpCode(secret, timestamp + offset * 30000);
    let diff = 0; for (let i = 0; i < 6; i++) diff |= expected.charCodeAt(i) ^ String(code).charCodeAt(i);
    if (diff === 0) return current + offset;
  }
  return null;
}
export async function verifyTotp(secret, code, timestamp = Date.now(), window = 1) {
  return (await matchingTotpStep(secret, code, timestamp, window)) !== null;
}
export async function encryptSecret(secret, rawKey) {
  const keyBytes = typeof rawKey === "string" ? base64UrlToBytes(rawKey) : rawKey;
  if (!(keyBytes instanceof Uint8Array) || keyBytes.length !== 32) throw new TypeError("MFA encryption key must be 32 bytes");
  const iv = randomBytes(12);
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(secret));
  return bytesToBase64Url(new Uint8Array([...iv, ...new Uint8Array(ciphertext)]));
}
export async function decryptSecret(value, rawKey) {
  const keyBytes = typeof rawKey === "string" ? base64UrlToBytes(rawKey) : rawKey;
  if (!(keyBytes instanceof Uint8Array) || keyBytes.length !== 32) throw new TypeError("MFA encryption key must be 32 bytes");
  const packed = base64UrlToBytes(value), iv = packed.slice(0, 12), ciphertext = packed.slice(12);
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  return decoder.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext));
}
export const ROLE_PERMISSIONS = Object.freeze({
  owner: ["*"],
  accountant: ["dashboard.read", "accounts.read", "accounts.write", "payments.read", "payments.write", "reports.read", "gst.read", "tds.read", "documents.read", "documents.write"],
  ca: ["dashboard.read", "reports.read", "gst.read", "tds.read", "documents.read", "exports.ca"],
  manager: ["dashboard.operations", "orders.read", "orders.write", "production.read", "production.write", "inventory.read", "inventory.write", "dispatch.read", "dispatch.write"],
  worker: []
});
export function hasPermission(role, overrides, permission) {
  if (role === "owner") return true;
  const override = overrides && Object.prototype.hasOwnProperty.call(overrides, permission) ? overrides[permission] : undefined;
  if (override === false) return false;
  if (override === true) return true;
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}
