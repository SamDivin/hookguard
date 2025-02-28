import crypto from "node:crypto";
export type KeyRing = ReadonlyMap<string, ReadonlyMap<string, Buffer>>;
export type HookHeaders = {
  timestamp: unknown;
  signature: unknown;
  keyId: unknown;
};
export type Decision =
  | { ok: true; timestamp: number; keyId: string }
  | {
      ok: false;
      reason: "PROVIDER" | "HEADER" | "WINDOW" | "KEY" | "SIGNATURE";
    };
/** Authenticates exact received bytes; JSON parsing and SQL occur only afterward. */
export function verify(
  raw: Buffer,
  provider: string,
  headers: HookHeaders,
  keys: KeyRing,
  nowSeconds = Math.floor(Date.now() / 1000),
): Decision {
  const ring = keys.get(provider);
  if (!ring) return { ok: false, reason: "PROVIDER" };
  const { timestamp, signature, keyId } = headers;
  if (
    typeof timestamp !== "string" ||
    !/^\d{10}$/.test(timestamp) ||
    typeof signature !== "string" ||
    !/^v1=[a-f0-9]{64}$/.test(signature) ||
    typeof keyId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,40}$/.test(keyId)
  )
    return { ok: false, reason: "HEADER" };
  const seconds = Number(timestamp);
  if (Math.abs(nowSeconds - seconds) > 300)
    return { ok: false, reason: "WINDOW" };
  const key = ring.get(keyId);
  if (!key) return { ok: false, reason: "KEY" };
  const expected = crypto
    .createHmac("sha256", key)
    .update(timestamp + ".")
    .update(raw)
    .digest();
  return crypto.timingSafeEqual(
    expected,
    Buffer.from(signature.slice(3), "hex"),
  )
    ? { ok: true, timestamp: seconds, keyId }
    : { ok: false, reason: "SIGNATURE" };
}
export function sign(raw: Buffer, timestamp: string, key: Buffer) {
  return (
    "v1=" +
    crypto
      .createHmac("sha256", key)
      .update(timestamp + ".")
      .update(raw)
      .digest("hex")
  );
}
