import { it, expect } from "vitest";
import { sign, verify, type KeyRing } from "../src/shared/signature.js";
const key = Buffer.alloc(32, 7),
  old = Buffer.alloc(32, 9),
  now = 1_800_000_000,
  raw = Buffer.from('{"amount":100,"note":"é"}'),
  keys: KeyRing = new Map([
    [
      "momo-sim",
      new Map([
        ["current", key],
        ["previous", old],
      ]),
    ],
  ]),
  headers = (seconds = now, k = key, keyId = "current") => ({
    timestamp: String(seconds),
    keyId,
    signature: sign(raw, String(seconds), k),
  });
it("authenticates the exact bytes, including Unicode and whitespace", () => {
  expect(verify(raw, "momo-sim", headers(), keys, now).ok).toBe(true);
  expect(
    verify(
      Buffer.from('{ "amount":100,"note":"é"}'),
      "momo-sim",
      headers(),
      keys,
      now,
    ).ok,
  ).toBe(false);
});
it("accepts precisely the inclusive five-minute past/future boundaries", () => {
  for (const t of [now - 300, now + 300])
    expect(verify(raw, "momo-sim", headers(t), keys, now).ok).toBe(true);
  for (const t of [now - 301, now + 301])
    expect(verify(raw, "momo-sim", headers(t), keys, now)).toEqual({
      ok: false,
      reason: "WINDOW",
    });
});
it("rejects forged digests and malformed signature lengths without unsafe comparison", () => {
  for (const signature of [
    "v1=" + "0".repeat(64),
    "v1=ff",
    "v1=" + "f".repeat(66),
    "v2=" + "f".repeat(64),
    ["v1=test"],
  ])
    expect(
      verify(raw, "momo-sim", { ...headers(), signature }, keys, now).ok,
    ).toBe(false);
});
it("rejects ambiguous numeric timestamps and duplicate/coerced headers", () => {
  for (const timestamp of [
    " 1800000000",
    "1800000000.0",
    "1.8e9",
    "01800000000",
    1800000000,
    ["1800000000"],
  ])
    expect(
      verify(raw, "momo-sim", { ...headers(), timestamp }, keys, now).ok,
    ).toBe(false);
});
it("separates provider scopes and rejects prototype-like unknown IDs", () => {
  for (const p of ["bank-sim", "constructor", "__proto__"])
    expect(verify(raw, p, headers(), keys, now).ok).toBe(false);
});
it("rotation accepts an explicitly configured previous key, not a guessed key ID", () => {
  expect(
    verify(raw, "momo-sim", headers(now, old, "previous"), keys, now).ok,
  ).toBe(true);
  expect(
    verify(raw, "momo-sim", headers(now, key, "unknown"), keys, now).ok,
  ).toBe(false);
  expect(
    verify(raw, "momo-sim", headers(now, key, "previous"), keys, now).ok,
  ).toBe(false);
});
