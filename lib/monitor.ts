import { randomUUID } from "node:crypto";
import { getRepoAsync } from "./db/client";
import { fetchMarkets } from "./jupiter";
import { createPhoenix, type Phoenix } from "./phoenix";
import { reconcileExecutions } from "./recovery";
import { runTick } from "./tick";

const owner = randomUUID();
const runtime = globalThis as typeof globalThis & { tripwireMonitorStarted?: boolean; tripwireStopping?: boolean; tripwireStopMonitor?: () => Promise<void> };
let live: Phoenix | undefined;
function livePhoenix() {
  if (!process.env.BOT_SECRET_KEY) throw new Error("Trading service configuration is incomplete.");
  return live ??= createPhoenix({ rpcUrl: process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com", botSecretKey: process.env.BOT_SECRET_KEY, subaccountIndex: Number(process.env.PHOENIX_SUBACCOUNT_INDEX ?? 0) });
}
const phoenix: Phoenix = {
  isDelegatedToBot: wallet => livePhoenix().isDelegatedToBot(wallet),
  orderContext: (wallet, symbol) => livePhoenix().orderContext(wallet, symbol),
  placeOrder: (wallet, symbol, plan, onPrepared) => livePhoenix().placeOrder(wallet, symbol, plan, onPrepared),
  transactionStatus: submission => livePhoenix().transactionStatus!(submission),
};

export async function monitorPass() {
  const repo = await getRepoAsync();
  if (runtime.tripwireStopping) return;
  const liveEnabled = process.env.TRIPWIRE_LIVE_TRADING === "true";
  if (!await repo.acquireMonitor(owner, new Date(), liveEnabled)) return;
  let ownsLease = true;
  const renewal = setInterval(() => { if (runtime.tripwireStopping) return; void repo.renewMonitor(owner).then(ok => { ownsLease = ok; }).catch(() => { ownsLease = false; }); }, 20_000);
  try {
    await reconcileExecutions(repo, phoenix, () => ownsLease && !runtime.tripwireStopping);
    let dataIssue = false;
    await runTick({ repo, limits: repo.getLimits, expireRule: repo.expireRule, pauseLive: repo.pauseLiveForWallet, recordSubmission: repo.recordSubmission, hasUnresolvedLive: repo.hasUnresolvedLive, phoenix, practice: repo.simulateRule, fetchMarkets: async ids => { const markets = await fetchMarkets(ids); if (markets.size !== ids.length) dataIssue = true; return markets; }, liveEnabled, canContinue: () => ownsLease && !runtime.tripwireStopping, now: () => new Date(), log: message => console.log(`[monitor] ${message}`) });
    if (!runtime.tripwireStopping) await repo.finishMonitor(owner, dataIssue ? "Some market data is unavailable. Affected rules are waiting." : undefined);
  } catch (e) {
    console.error("[monitor] pass failed", e);
    if (!runtime.tripwireStopping) await repo.finishMonitor(owner, "Monitoring check failed. Retrying automatically.");
  } finally { clearInterval(renewal); }
}

export function startMonitor() {
  if (runtime.tripwireMonitorStarted) return;
  runtime.tripwireMonitorStarted = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  runtime.tripwireStopMonitor = async () => {
    runtime.tripwireStopping = true;
    if (timer) clearTimeout(timer);
    await pending;
    await (await getRepoAsync()).releaseMonitor(owner);
  };
  const loop = async () => {
    if (runtime.tripwireStopping) return;
    pending = monitorPass();
    try { await pending; } catch (e) { console.error("[monitor] unavailable", e); }
    if (!runtime.tripwireStopping) timer = setTimeout(() => void loop(), 15_000).unref();
  };
  void loop();
}

export async function stopMonitor() {
  await runtime.tripwireStopMonitor?.();
}
