import fs from "node:fs";
import os from "node:os";
import express from "express";
import { verify, sign, type KeyRing } from "../src/shared/signature.js";
import { createService } from "../src/server/service.js";
const key = Buffer.alloc(32, 7),
  keys: KeyRing = new Map([["momo-sim", new Map([["current", key]])]]),
  now = Math.floor(Date.now() / 1000),
  original = Buffer.from(
    JSON.stringify({
      eventId: "benchmark",
      reference: "benchmark-ref",
      sequence: 1,
      state: "FUNDED",
      amount: 125000,
      currency: "RWF",
    }),
  ),
  raw = Buffer.concat([original, Buffer.alloc(16384 - original.length, 0x20)]);
const cases = {
  forged: {
    timestamp: String(now),
    keyId: "current",
    signature: "v1=" + "0".repeat(64),
  },
  expired: {
    timestamp: String(now - 301),
    keyId: "current",
    signature: sign(raw, String(now - 301), key),
  },
};
const summary = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y),
    p = (n: number) => a[Math.min(a.length - 1, Math.ceil(a.length * n) - 1)];
