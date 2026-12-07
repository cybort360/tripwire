import { describe, expect, it, vi } from "vitest";
import type { Phoenix } from "./phoenix";
import { runTick, type TickDeps } from "./tick";
import type { MarketSnapshot, Rule } from "./types";

const now = new Date("2026-12-04T21:41:00Z");

const rule = (over: Partial<Rule> = {}): Rule => ({
  id: "r1",
  ownerWallet: "W1",
  marketId: "m1",
  marketTitle: "BTC Up",
  trigger: { kind: "resolves_yes" },
  symbol: "SOL",
  action: { kind: "open_long", notionalUsdc: 10 },
  status: "armed",
  createdAt: now,
  oddsMetSince: null,
  ...over,
});

const snap = (over: Partial<MarketSnapshot> = {}): MarketSnapshot => ({
  marketId: "m1",
  status: "closed",
  result: "yes",
  yesProb: null,
  fetchedAt: now,
  ...over,
});

function setup(opts: { rules?: Rule[]; markets?: MarketSnapshot[]; delegated?: boolean; placeOrder?: Phoenix["placeOrder"] } = {}) {
  let armed = opts.rules ?? [rule()];
  const claimed = new Set<string>();
  const repo = {
    listArmed: vi.fn(async () => armed.filter((r) => !claimed.has(r.id))),
    claimRule: vi.fn(async (id: string) => {
      if (claimed.has(id)) return false;
      claimed.add(id);
      return true;
    }),
    finishRule: vi.fn(async () => {}),
    setOddsMetSince: vi.fn(async () => {}),
    pauseAllForWallet: vi.fn(async (w: string) => {
      armed = armed.filter((r) => r.ownerWallet !== w);
    }),
  };
  const phoenix: Phoenix = {
    isDelegatedToBot: vi.fn(async () => opts.delegated ?? true),
    orderContext: vi.fn(async () => ({ markPrice: 200, positionBase: 0, collateralUsdc: 100, openNotionalUsdc: 0, baseStep: 0.01 })),
    placeOrder: vi.fn(opts.placeOrder ?? (async () => "sig1")),
  };
  const markets = opts.markets ?? [snap()];
  const fetchMarkets = vi.fn(async (ids: string[]) => new Map(markets.filter((m) => ids.includes(m.marketId)).map((m) => [m.marketId, m])));
  const deps: TickDeps = { repo, phoenix, fetchMarkets, now: () => now, log: () => {} };
  return { deps, repo, phoenix, fetchMarkets };
}

describe("runTick", () => {
  it("fires a rule whose trigger is met", async () => {
    const { deps, repo, phoenix } = setup();
    expect(await runTick(deps)).toEqual({ fired: 1, failed: 0, expired: 0 });
    expect(repo.claimRule).toHaveBeenCalledWith("r1");
    expect(phoenix.placeOrder).toHaveBeenCalledWith("W1", "SOL", { side: "buy", baseUnits: 0.05, reduceOnly: false, priceLimitUsd: 202 });
    expect(repo.finishRule).toHaveBeenCalledWith("r1", "fired", { snapshot: snap(), txSignature: "sig1" });
  });

  it("never places the same rule twice across ticks", async () => {
    const { deps, phoenix } = setup();
    await runTick(deps);
    await runTick(deps);
    expect(phoenix.placeOrder).toHaveBeenCalledTimes(1);
  });

  it("pauses and skips a user who revoked delegation", async () => {
    const { deps, repo, phoenix } = setup({ delegated: false });
    await runTick(deps);
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
    expect(repo.claimRule).not.toHaveBeenCalled();
    expect(repo.pauseAllForWallet).toHaveBeenCalledWith("W1");
  });

  it("fails the rule without an order when planning refuses", async () => {
    const { deps, repo, phoenix } = setup({ rules: [rule({ action: { kind: "close" } })] });
    expect(await runTick(deps)).toEqual({ fired: 0, failed: 1, expired: 0 });
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
    expect(repo.finishRule).toHaveBeenCalledWith("r1", "failed", { snapshot: snap(), error: "no open position" });
  });

  it("fails the rule when the order throws", async () => {
    const { deps, repo } = setup({
      placeOrder: async () => {
        throw new Error("insufficient margin");
      },
    });
    expect(await runTick(deps)).toEqual({ fired: 0, failed: 1, expired: 0 });
    expect(repo.finishRule).toHaveBeenCalledWith("r1", "failed", { snapshot: snap(), error: "insufficient margin" });
  });

  it("expires a rule that can no longer fire, without an order", async () => {
    const { deps, repo, phoenix } = setup({ markets: [snap({ result: "no" })] });
    expect(await runTick(deps)).toEqual({ fired: 0, failed: 0, expired: 1 });
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
    expect(repo.finishRule).toHaveBeenCalledWith("r1", "expired", { snapshot: snap({ result: "no" }) });
  });

  it("leaves a rule alone when its market is missing, still processing others", async () => {
    const { deps, repo, phoenix } = setup({
      rules: [rule({ id: "r1", marketId: "gone" }), rule({ id: "r2", marketId: "m1" })],
    });
    await runTick(deps);
    expect(repo.claimRule).toHaveBeenCalledTimes(1);
    expect(repo.claimRule).toHaveBeenCalledWith("r2");
    expect(phoenix.placeOrder).toHaveBeenCalledTimes(1);
  });

  it("fetches each market once per tick", async () => {
    const { deps, fetchMarkets } = setup({
      rules: [rule({ id: "a" }), rule({ id: "b" }), rule({ id: "c", marketId: "m2" })],
      markets: [snap({ result: null }), snap({ marketId: "m2", result: null })],
    });
    await runTick(deps);
    expect(fetchMarkets).toHaveBeenCalledTimes(1);
    expect(fetchMarkets).toHaveBeenCalledWith(["m1", "m2"]);
  });

  it("keeps going when one rule's processing blows up", async () => {
    const { deps, phoenix } = setup({ rules: [rule({ id: "a", ownerWallet: "W1" }), rule({ id: "b", ownerWallet: "W2" })] });
    vi.mocked(phoenix.isDelegatedToBot).mockImplementation(async (w) => {
      if (w === "W1") throw new Error("rpc down");
      return true;
    });
    await runTick(deps);
    expect(phoenix.placeOrder).toHaveBeenCalledTimes(1);
    expect(phoenix.placeOrder).toHaveBeenCalledWith("W2", "SOL", expect.anything());
  });

  describe("odds triggers hold for 30 seconds before firing", () => {
    const oddsRule = (since: Date | null) => rule({ trigger: { kind: "odds_above", pct: 60 }, oddsMetSince: since });
    const crossed = snap({ status: "open", result: null, yesProb: 0.7 });
    const ago = (s: number) => new Date(now.getTime() - s * 1000);

    it("starts the clock the first time the odds cross, without firing", async () => {
      const { deps, repo, phoenix } = setup({ rules: [oddsRule(null)], markets: [crossed] });
      expect(await runTick(deps)).toEqual({ fired: 0, failed: 0, expired: 0 });
      expect(repo.setOddsMetSince).toHaveBeenCalledWith("r1", now);
      expect(phoenix.placeOrder).not.toHaveBeenCalled();
    });

    it("keeps waiting while the odds have held for less than 30 seconds", async () => {
      const { deps, repo, phoenix } = setup({ rules: [oddsRule(ago(15))], markets: [crossed] });
      await runTick(deps);
      expect(phoenix.placeOrder).not.toHaveBeenCalled();
      expect(repo.setOddsMetSince).not.toHaveBeenCalled();
    });

    it("fires once the odds have held for 30 seconds", async () => {
      const { deps, phoenix } = setup({ rules: [oddsRule(ago(30))], markets: [crossed] });
      expect(await runTick(deps)).toEqual({ fired: 1, failed: 0, expired: 0 });
      expect(phoenix.placeOrder).toHaveBeenCalledTimes(1);
    });

    it("resets the clock when the odds fall back", async () => {
      const { deps, repo, phoenix } = setup({ rules: [oddsRule(ago(20))], markets: [snap({ status: "open", result: null, yesProb: 0.5 })] });
      await runTick(deps);
      expect(repo.setOddsMetSince).toHaveBeenCalledWith("r1", null);
      expect(phoenix.placeOrder).not.toHaveBeenCalled();
    });

    it("restarts the hold when source data becomes stale", async () => {
      const stale = snap({ status: "open", result: null, yesProb: 0.5, fetchedAt: ago(60) });
      const { deps, repo } = setup({ rules: [oddsRule(ago(20))], markets: [stale] });
      await runTick(deps);
      expect(repo.setOddsMetSince).toHaveBeenCalledWith("r1", null);
    });

    it("still fires resolution triggers on the first check", async () => {
      const { deps, repo } = setup();
      expect(await runTick(deps)).toMatchObject({ fired: 1 });
      expect(repo.setOddsMetSince).not.toHaveBeenCalled();
    });
  });
});

describe("durable submissions", () => {
  it("persists a signature before broadcast and preserves a network failure as unconfirmed", async () => {
    const events: string[] = [];
    const { deps, repo } = setup({ placeOrder: async (_w, _s, _p, prepared) => {
      await prepared!({ signature: "saved", lastValidBlockHeight: "99" });
      events.push("broadcast");
      throw new Error("network timeout");
    } });
    deps.recordSubmission = async () => { events.push("persist"); };
    await runTick(deps);
    expect(events).toEqual(["persist", "broadcast"]);
    expect(repo.finishRule).toHaveBeenCalledWith("r1", "unconfirmed", expect.objectContaining({ txSignature: "saved" }));
  });
  it("does not broadcast if saving the signed identity fails", async () => {
    const broadcast = vi.fn();
    const { deps } = setup({ placeOrder: async (_w, _s, _p, prepared) => {
      await prepared!({ signature: "saved", lastValidBlockHeight: "99" });
      broadcast(); return "saved";
    } });
    deps.recordSubmission = async () => { throw new Error("DB offline"); };
    await runTick(deps);
    expect(broadcast).not.toHaveBeenCalled();
  });
  it("blocks another live order while the wallet has an unresolved submission", async () => {
    const { deps, phoenix, repo } = setup();
    deps.hasUnresolvedLive = async () => true;
    await runTick(deps);
    expect(repo.claimRule).not.toHaveBeenCalled();
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
  });
  it("keeps live execution off when the monitor is configured for practice and alerts", async () => {
    const { deps, phoenix } = setup(); deps.liveEnabled = false;
    await runTick(deps);
    expect(phoenix.isDelegatedToBot).not.toHaveBeenCalled();
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
  });
});

describe("personal execution controls", () => {
  it("expires a rule without market data or account calls", async () => {
    const { deps, phoenix, repo } = setup({ rules: [rule({ expiresAt: new Date(now.getTime() - 1) })], markets: [] });
    deps.expireRule = vi.fn(async () => true);
    expect(await runTick(deps)).toMatchObject({ expired: 1 });
    expect(deps.expireRule).toHaveBeenCalledWith("r1");
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
    expect(repo.claimRule).not.toHaveBeenCalled();
  });
  it("enforces a lower personal cap at execution time", async () => {
    const { deps, phoenix, repo } = setup();
    deps.limits = async () => ({ maxTotalNotionalUsdc: 5, maxLeverage: 1, openSlippage: 0.005, closeSlippage: 0.01 });
    await runTick(deps);
    expect(phoenix.placeOrder).not.toHaveBeenCalled();
    expect(repo.finishRule).toHaveBeenCalledWith("r1", "failed", expect.objectContaining({ error: "exceeds $5 limit" }));
  });
});

it("does not broadcast if the rule expires while the order is being prepared", async () => {
  let time = now;
  const broadcast = vi.fn();
  const { deps, repo } = setup({ rules: [rule({ expiresAt: new Date(now.getTime() + 1000) })], placeOrder: async (_w, _s, _p, prepared) => {
    time = new Date(now.getTime() + 2000);
    await prepared!({ signature: "not-broadcast", lastValidBlockHeight: "99" });
    broadcast(); return "not-broadcast";
  } });
  deps.now = () => time;
  deps.recordSubmission = vi.fn();
  expect(await runTick(deps)).toMatchObject({ expired: 1 });
  expect(broadcast).not.toHaveBeenCalled();
  expect(deps.recordSubmission).not.toHaveBeenCalled();
  expect(repo.finishRule).toHaveBeenCalledWith("r1", "expired", expect.anything());
});

it("does not broadcast when the source snapshot becomes stale during signing", async () => {
  let current=now;
  const broadcast=vi.fn();
  const {deps,repo}=setup({placeOrder:async(_w,_s,_p,prepared)=>{
    current=new Date(now.getTime()+31000);
    await prepared!({signature:"never-sent",lastValidBlockHeight:"99"});
    broadcast();return "never-sent";
  }});
  deps.now=()=>current;deps.recordSubmission=vi.fn();
  await runTick(deps);
  expect(broadcast).not.toHaveBeenCalled();expect(deps.recordSubmission).not.toHaveBeenCalled();
  expect(repo.finishRule).toHaveBeenCalledWith("r1","failed",expect.objectContaining({error:expect.stringContaining("no longer fresh")}));
});
