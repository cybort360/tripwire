import { describe, expect, it } from "vitest";
import { readApiJson } from "./http";
const fallback = "Sign-in service is unavailable. Please retry.";
describe("API response handling", () => {
  it("reports an empty server failure without a JSON parser error", async () => {
    await expect(readApiJson(new Response(null, { status: 500 }), fallback)).rejects.toThrow(fallback);
  });
  it("handles an HTML error page", async () => {
    await expect(readApiJson(new Response("<html>Unavailable</html>", { status: 502 }), fallback)).rejects.toThrow(fallback);
  });
  it("preserves a structured validation message", async () => {
    await expect(readApiJson(Response.json({ error: "Wallet signature expired" }, { status: 401 }), fallback)).rejects.toThrow("Wallet signature expired");
  });
  it("rejects an empty success response", async () => {
    await expect(readApiJson(new Response(null, { status: 200 }), fallback)).rejects.toThrow(fallback);
  });
  it("returns a successful session response", async () => {
    await expect(readApiJson(Response.json({ wallet: "wallet-address" }), fallback)).resolves.toEqual({ wallet: "wallet-address" });
  });
});
