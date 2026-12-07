import { describe, expect, it, vi } from "vitest";
import { reconcileExecutions } from "./recovery";
import type { Repo } from "./db/rules";
import type { SubmissionStatus } from "./submission";

function setup(status: SubmissionStatus | Error) {
  const finishRule = vi.fn();
  const snapshot = { marketId: "m", status: "closed", result: "yes", yesProb: 1, fetchedAt: new Date() };
  const pendingExecutions = vi.fn(async () => [{ fire: { txSignature: "saved-signature", lastValidBlockHeight: "99", marketSnapshot: snapshot }, rule: { id: "r" } }]);
  const repo = { pendingExecutions, finishRule, markStalledClaims: vi.fn() } as unknown as Pick<Repo, "pendingExecutions" | "finishRule" | "markStalledClaims">;
  const transactionStatus = vi.fn(async () => { if (status instanceof Error) throw status; return status; });
  return { repo, finishRule, transactionStatus };
}
describe("execution reconciliation", () => {
  it.each(["confirmed", "rejected", "expired"] as const)("records %s for the existing signature", async status => {
    const d = setup(status);
    await reconcileExecutions(d.repo, { transactionStatus: d.transactionStatus });
    expect(d.transactionStatus).toHaveBeenCalledWith({ signature: "saved-signature", lastValidBlockHeight: "99" });
    expect(d.finishRule).toHaveBeenCalledWith("r", status === "confirmed" ? "fired" : "failed", expect.objectContaining({ txSignature: "saved-signature", state: status }));
  });
  it.each(["pending", new Error("RPC offline")])("preserves uncertainty without retrying an order", async status => {
    const d = setup(status as SubmissionStatus | Error);
    await reconcileExecutions(d.repo, { transactionStatus: d.transactionStatus });
    expect(d.finishRule).not.toHaveBeenCalled();
  });
});

it("does not update an outcome after losing the monitoring lease", async () => {
  const d = setup("confirmed");
  let ownsLease = true;
  const transactionStatus = vi.fn(async () => { ownsLease = false; return "confirmed" as const; });
  await reconcileExecutions(d.repo, { transactionStatus }, () => ownsLease);
  expect(d.finishRule).not.toHaveBeenCalled();
});
