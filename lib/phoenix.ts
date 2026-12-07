import { createPhoenixClient, getTraderDecoder, OrderFlags, Side } from "@ellipsis-labs/rise";
import {
  address,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type KeyPairSigner,
} from "@solana/kit";
import type { Submission, SubmissionStatus } from "./submission";
import bs58 from "bs58";
import { PhoenixAccountMissingError } from "./phoenix-errors";
import type { OrderContext, OrderPlan } from "./plan-order";

/** What the worker needs from Phoenix. The real implementation is createPhoenix (below). */
export interface Phoenix {
  isDelegatedToBot(wallet: string): Promise<boolean>;
  orderContext(wallet: string, symbol: string): Promise<Omit<OrderContext, "limits">>;
  /** Places a market order as the bot (position authority) on the user's account. Returns the tx signature. */
  placeOrder(wallet: string, symbol: string, plan: OrderPlan, onPrepared?: (submission: Submission) => Promise<void>): Promise<string>;
  transactionStatus?(submission: Submission): Promise<SubmissionStatus>;
}

// ---------------------------------------------------------------------------
// Real implementation (mainnet). Unit-tested only through the Phoenix interface;
// verified end to end by the mainnet check in Task 6 / the Phoenix spike.
// ---------------------------------------------------------------------------


const API = "https://perp-api.phoenix.trade";

/** Order packet params for a plan. Closing orders are reduce-only, so a stale read can never flip a position; every order carries a price limit. */
export function marketOrderParams(symbol: string, plan: OrderPlan) {
  return {
    symbol,
    side: plan.side === "buy" ? Side.Bid : Side.Ask,
    baseUnits: String(plan.baseUnits),
    priceLimitUsd: String(plan.priceLimitUsd),
    orderFlags: plan.reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None,
  };
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`Phoenix ${path} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Phoenix prices come back as a number, a decimal string, { price }, or { value }. */
export function toNumber(x: unknown): number {
  let v = x;
  if (typeof v === "object" && v !== null) {
    const o = v as { price?: unknown; value?: unknown };
    v = o.price ?? o.value;
  }
  if (typeof v !== "number" && typeof v !== "string") throw new Error(`unexpected Phoenix number: ${JSON.stringify(x)}`);
  const n = Number(v);
  if (v === "" || !Number.isFinite(n)) throw new Error(`unexpected Phoenix number: ${JSON.stringify(x)}`);
  return n;
}

interface StateSubaccount {
  subaccountIndex: number;
  collateral: string;
  positions: { symbol: string; basePositionLots: string }[];
  margin?: { positions?: Record<string, { positionValue: string }> } | null;
}

export function createPhoenix(opts: { rpcUrl: string; botSecretKey: string; subaccountIndex: number }): Phoenix {
  const client = createPhoenixClient({ rpcUrl: opts.rpcUrl, ws: false, exchangeMetadata: { stream: false } });
  const rpc = createSolanaRpc(opts.rpcUrl);
  const sub = opts.subaccountIndex;
  let bot: Promise<KeyPairSigner> | undefined;
  const getBot = () => (bot ??= createKeyPairSignerFromBytes(bs58.decode(opts.botSecretKey)));
  const decimals = new Map<string, number>();

  async function baseLotsDecimals(symbol: string): Promise<number> {
    if (!decimals.has(symbol)) {
      const m = await getJson<{ baseLotsDecimals: number }>(`/v1/view/exchange/market/${encodeURIComponent(symbol)}`);
      decimals.set(symbol, m.baseLotsDecimals);
    }
    return decimals.get(symbol)!;
  }

  async function confirm(signature: string): Promise<void> {
    for (let i = 0; i < 30; i++) {
      const { value } = await rpc.getSignatureStatuses([signature as never]).send();
      const s = value[0];
      if (s?.err) throw new Error(`transaction failed: ${JSON.stringify(s.err)}`);
      if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") return;
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`transaction not confirmed after 30s: ${signature}`);
  }

  return {
    async isDelegatedToBot(wallet) {
      const traderAddress = await client.pda.getTraderAddress({ authority: address(wallet) as never, traderPdaIndex: 0, subaccountIndex: sub });
      const { value: account } = await rpc.getAccountInfo(traderAddress as never, { encoding: "base64", commitment: "confirmed" }).send();
      if (!account) throw new PhoenixAccountMissingError(sub);
      const trader = getTraderDecoder().decode(Buffer.from(account.data[0], "base64"));
      return String(trader.positionAuthority) === String((await getBot()).address);
    },

    async orderContext(wallet, symbol) {
      const [state, mark, bld] = await Promise.all([
        getJson<{ snapshot: { subaccounts: StateSubaccount[] } }>(`/v1/trader/state/${wallet}`),
        getJson<{ markPrice: unknown }>(`/v1/market/${encodeURIComponent(symbol)}/mark-price`),
        baseLotsDecimals(symbol),
      ]);
      const acct = state.snapshot.subaccounts.find((s) => s.subaccountIndex === sub);
      if (!acct) throw new Error(`no Phoenix sub-account ${sub} for ${wallet}`);
      const lotSize = 10 ** -bld;
      const pos = acct.positions.find((p) => p.symbol === symbol);
      const openNotionalUsdc = Object.values(acct.margin?.positions ?? {}).reduce((sum, p) => sum + Math.abs(Number(p.positionValue)), 0);
      return {
        markPrice: toNumber(mark.markPrice),
        positionBase: pos ? Number(pos.basePositionLots) * lotSize : 0,
        collateralUsdc: Number(acct.collateral),
        openNotionalUsdc,
        baseStep: lotSize,
      };
    },

    async transactionStatus(submission) {
      const { value } = await rpc.getSignatureStatuses([submission.signature as never], { searchTransactionHistory: true }).send();
      const status = value[0];
      if (status?.err) return "rejected";
      if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return "confirmed";
      if (!status && await rpc.getBlockHeight({ commitment: "confirmed" }).send() > BigInt(submission.lastValidBlockHeight)) return "expired";
      return "pending";
    },

    async placeOrder(wallet, symbol, plan, onPrepared) {
      const signer = await getBot();
      const orderPacket = await client.orderPackets.buildMarketOrderPacket(marketOrderParams(symbol, plan));
      const ix = await client.ixs.placeMarketOrder({
        authority: address(wallet) as never,
        positionAuthority: signer.address as never,
        symbol: symbol as never,
        orderPacket,
        traderSubaccountIndex: sub,
      } as never);
      const { value: blockhash } = await rpc.getLatestBlockhash().send();
      const tx = await signTransactionMessageWithSigners(
        pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayerSigner(signer, m),
          (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
          (m) => appendTransactionMessageInstruction(ix as never, m),
        ),
      );
      const signature = getSignatureFromTransaction(tx);
      if (onPrepared) await onPrepared({ signature, lastValidBlockHeight: String(blockhash.lastValidBlockHeight) });
      await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64" }).send();
      await confirm(signature);
      return signature;
    },
  };
}
