import { describe, expect, it, vi } from "vitest";
import { delegationStatus } from "./delegation-status";
import { PhoenixAccountMissingError } from "./phoenix-errors";

const base = () => ({ bot: vi.fn(async () => "bot-address"), check: vi.fn(async () => true), subaccountIndex: 2 });
describe("Phoenix setup status", () => {
  it("returns the actual configured account and enabled authority", async () => {
    const d = base();
    expect(await delegationStatus("wallet", d)).toEqual({ status: 200, body: { bot: "bot-address", delegated: true, hasPhoenixAccount: true, subaccountIndex: 2 } });
  });
  it("distinguishes an existing account without trading permission", async () => {
    const d = base(); d.check.mockResolvedValue(false);
    const result = await delegationStatus("wallet", d);
    expect(result.body).toMatchObject({ hasPhoenixAccount: true, delegated: false });
  });
  it("marks an account missing only for a confirmed missing-account result", async () => {
    const d = base(); d.check.mockRejectedValue(new PhoenixAccountMissingError(2));
    const result = await delegationStatus("wallet", d);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ hasPhoenixAccount: false, delegated: false });
  });
  it("does not turn a rate limit or RPC outage into an onboarding instruction", async () => {
    const d = base(); d.check.mockRejectedValue(new Error("HTTP 429"));
    const result = await delegationStatus("wallet", d);
    expect(result.status).toBe(502);
    expect(result.body.hasPhoenixAccount).toBeNull();
    expect(result.body).toHaveProperty("error");
  });
  it("returns service unavailability without leaking configuration or key errors", async () => {
    const d = base(); d.bot.mockRejectedValue(new Error("sensitive signing configuration"));
    const result = await delegationStatus("wallet", d);
    expect(result.status).toBe(503);
    expect(JSON.stringify(result.body)).not.toContain("sensitive");
    expect(d.check).not.toHaveBeenCalled();
  });
});
