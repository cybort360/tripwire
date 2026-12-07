import { describe, expect, it } from "vitest";
import { createSessionToken, verifySessionToken } from "./session";

const secret = "test-secret-at-least-32-characters-long";
const now = new Date("2026-12-04T22:00:00Z");

describe("session tokens", () => {
  it("round-trips the wallet", () => {
    const t = createSessionToken("W1", now, secret);
    expect(verifySessionToken(t, now, secret)).toBe("W1");
  });

  it("expires after 24 hours", () => {
    const t = createSessionToken("W1", now, secret);
    expect(verifySessionToken(t, new Date(now.getTime() + 24 * 3600_000 + 1), secret)).toBeNull();
  });

  it("rejects a tampered wallet or a different secret", () => {
    const t = createSessionToken("W1", now, secret);
    const [, exp, mac] = t.split(".");
    expect(verifySessionToken(`W2.${exp}.${mac}`, now, secret)).toBeNull();
    expect(verifySessionToken(t, now, "another-secret-at-least-32-characters")).toBeNull();
  });

  it("rejects garbage", () => {
    expect(verifySessionToken(undefined, now, secret)).toBeNull();
    expect(verifySessionToken("nope", now, secret)).toBeNull();
  });
});
