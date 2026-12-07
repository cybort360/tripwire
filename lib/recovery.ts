import type { Repo } from "./db/rules";
import type { Phoenix } from "./phoenix";

/** Observe existing signatures only. Recovery never prepares or sends an order. */
export async function reconcileExecutions(repo: Pick<Repo, "pendingExecutions" | "finishRule" | "markStalledClaims">, phoenix: Pick<Phoenix, "transactionStatus">, canContinue: () => boolean = () => true) {
  if (!canContinue()) return;
  await repo.markStalledClaims(new Date());
  if (!phoenix.transactionStatus) return;
  for (const { fire, rule } of await repo.pendingExecutions()) {
    if (!canContinue()) return;
    if (!fire.txSignature || !fire.lastValidBlockHeight) continue;
    try {
      const status = await phoenix.transactionStatus({ signature: fire.txSignature, lastValidBlockHeight: fire.lastValidBlockHeight });
      if (!canContinue()) return;
      if (status === "pending") continue;
      await repo.finishRule(rule.id, status === "confirmed" ? "fired" : "failed", {
        snapshot: fire.marketSnapshot,
        txSignature: fire.txSignature,
        state: status === "confirmed" ? "confirmed" : status === "expired" ? "expired" : "rejected",
        ...(status === "confirmed" ? {} : { error: status === "expired" ? "Transaction was not found after its validity window. Review Phoenix before creating another trade." : "The transaction was rejected on-chain." }),
      });
    } catch { /* An RPC outage preserves the pending record and blocks further wallet submissions. */ }
  }
}
