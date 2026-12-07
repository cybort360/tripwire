import { PGlite } from "@electric-sql/pglite";
import bs58 from "bs58";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import nacl from "tweetnacl";
import { beforeEach, describe, expect, it } from "vitest";
import { createRuleHandler, loginHandler, patchRuleHandler, positionHandler, type ApiDeps } from "./api";
import { authMessage } from "./auth";
import { createRepo } from "./db/rules";
import * as schema from "./db/schema";
import type { MarketSnapshot } from "./types";

const now = new Date("2026-12-04T22:00:00Z");
const alice = nacl.sign.keyPair();
const bob = nacl.sign.keyPair();
const walletOf = (kp: nacl.SignKeyPair) => bs58.encode(kp.publicKey);

function signed(kp: nacl.SignKeyPair, at = now) {
  const wallet = walletOf(kp);
  const message = authMessage(wallet, at);
  const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey));
  return { wallet, message, signature };
}

const openMarket: MarketSnapshot = { marketId: "POLY-1", status: "open", result: null, yesProb: 0.4, fetchedAt: now, closesAt: new Date(now.getTime() + 86400000).toISOString() };

const ruleBody = {
  marketId: "POLY-1",
  marketTitle: "Core CPI MoM ≥ 0.3%",
  trigger: { kind: "odds_above", pct: 60 },
  symbol: "SPY",
  action: { kind: "reduce", pct: 50 },
};

let deps: ApiDeps;
let markets: MarketSnapshot[];
let position: { markPrice: number; positionBase: number; collateralUsdc: number; openNotionalUsdc: number; baseStep: number } | Error;

beforeEach(async () => {
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  markets = [openMarket];
  position = { markPrice: 600, positionBase: 2, collateralUsdc: 100, openNotionalUsdc: 20, baseStep: 0.01 };
  deps = {
    position: async () => {
      if (position instanceof Error) throw position;
      return position;
    },
    repo: createRepo(db),
    fetchMarkets: async (ids) => new Map(markets.filter((m) => ids.includes(m.marketId)).map((m) => [m.marketId, m])),
    now: () => now,
    sessionSecret: "test-secret-at-least-32-characters-long",
  };
});

describe("createRuleHandler", () => {
  it("creates an armed rule for a signed request", async () => {
    const res = await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "armed", symbol: "SPY", ownerWallet: walletOf(alice) });
  });

  it.each([
    ["resolved", { status: "closed", result: "yes" }],
    ["closed", { status: "closed", result: null }],
    ["cancelled", { status: "cancelled", result: null }],
  ] as const)("rejects a %s market", async (_name, over) => {
    markets = [{ ...openMarket, ...over }];
    const res = await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps);
    expect(res).toEqual({ status: 400, body: { error: "market already closed" } });
  });

  it("rejects a market Jupiter doesn't return", async () => {
    markets = [];
    const res = await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps);
    expect(res).toEqual({ status: 400, body: { error: "market not found" } });
  });

  it("rejects odds rules on markets without odds", async () => {
    markets = [{ ...openMarket, yesProb: null }];
    const res = await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps);
    expect(res).toEqual({ status: 400, body: { error: "this market has no odds; use a resolves YES/NO trigger" } });
  });

  it("returns the parser's message for a bad trigger or action", async () => {
    const res = await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, action: { kind: "reduce", pct: 150 } } }, deps);
    expect(res).toEqual({ status: 400, body: { error: "reduce must be a whole percent from 1 to 100" } });
  });

  it("rejects a bad symbol", async () => {
    const res = await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, symbol: "sol; drop" } }, deps);
    expect(res.status).toBe(400);
  });

});

describe("createRuleHandler: position checks", () => {
  const withAction = (action: unknown, symbol = "SPY") => ({ rule: { ...ruleBody, symbol, action } });

  it("refuses a close when there's no position to close", async () => {
    position = { ...(position as Exclude<typeof position, Error>), positionBase: 0 };
    const res = await createRuleHandler(walletOf(alice), withAction({ kind: "close" }), deps);
    expect(res).toEqual({ status: 400, body: { error: "You have no SPY position on Phoenix to close." } });
  });

  it("refuses a reduce when there's no position to cut", async () => {
    position = { ...(position as Exclude<typeof position, Error>), positionBase: 0 };
    const res = await createRuleHandler(walletOf(alice), withAction({ kind: "reduce", pct: 50 }), deps);
    expect(res).toEqual({ status: 400, body: { error: "You have no SPY position on Phoenix to cut." } });
  });

  it("arms a close when there is a position", async () => {
    expect((await createRuleHandler(walletOf(alice), withAction({ kind: "close" }), deps)).status).toBe(201);
  });

  it("refuses an open that would take open size past $50", async () => {
    const res = await createRuleHandler(walletOf(alice), withAction({ kind: "open_long", notionalUsdc: 35 }), deps);
    expect(res).toEqual({ status: 400, body: { error: "That would put $55 in open positions. Tripwire's cap is $50." } });
  });

  it("arms an open that stays within $50", async () => {
    expect((await createRuleHandler(walletOf(alice), withAction({ kind: "open_long", notionalUsdc: 30 }), deps)).status).toBe(201);
  });

  it("still arms when Phoenix can't be read; the check at fire time is the backstop", async () => {
    position = new Error("Phoenix /v1/trader/state → HTTP 503");
    expect((await createRuleHandler(walletOf(alice), withAction({ kind: "close" }), deps)).status).toBe(201);
  });
});

describe("positionHandler", () => {
  it("returns the signed size, mark price and dollar value for a symbol", async () => {
    position = { markPrice: 230, positionBase: -0.4, collateralUsdc: 100, openNotionalUsdc: 92, baseStep: 0.01 };
    expect(await positionHandler(walletOf(alice), "sol", deps)).toEqual({
      status: 200,
      body: { symbol: "SOL", positionBase: -0.4, markPrice: 230, notionalUsdc: 92, openNotionalUsdc: 92, collateralUsdc: 100 },
    });
  });

  it("rejects a bad symbol", async () => {
    expect((await positionHandler(walletOf(alice), "sol; drop", deps)).status).toBe(400);
  });

  it("reports Phoenix being unreachable as 502", async () => {
    position = new Error("Phoenix down");
    expect(await positionHandler(walletOf(alice), "SOL", deps)).toEqual({ status: 502, body: { error: "Couldn't read your Phoenix account right now." } });
  });
});

describe("patchRuleHandler", () => {
  it("pauses the owner's rule", async () => {
    const created = await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps);
    const id = (created.body as { id: string }).id;
    const res = await patchRuleHandler(walletOf(alice), id, { status: "paused" }, deps);
    expect(res).toMatchObject({ status: 200, body: { status: "paused" } });
  });

  it("forbids changing someone else's rule", async () => {
    const created = await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps);
    const id = (created.body as { id: string }).id;
    expect((await patchRuleHandler(walletOf(bob), id, { status: "paused" }, deps)).status).toBe(403);
  });

  it("returns 404 for an unknown rule", async () => {
    const res = await patchRuleHandler(walletOf(alice), "00000000-0000-0000-0000-000000000000", { status: "paused" }, deps);
    expect(res.status).toBe(404);
  });
});

describe("loginHandler", () => {
  it("returns a session token for a valid, fresh signature", async () => {
    const res = await loginHandler(signed(alice), deps);
    expect(res.status).toBe(200);
    expect((res.body as { wallet: string }).wallet).toBe(walletOf(alice));
    expect(typeof res.token).toBe("string");
  });

  it("refuses to reuse the same signature (replay)", async () => {
    const req = signed(alice);
    expect((await loginHandler(req, deps)).status).toBe(200);
    expect((await loginHandler(req, deps)).status).toBe(401);
  });

  it("refuses a second, differently-encoded signature for the same message (malleability)", async () => {
    const first = signed(alice);
    expect((await loginHandler(first, deps)).status).toBe(200);
    // Ed25519: S and S + L can both verify on lenient verifiers. Build the S + L twin.
    const sig = bs58.decode(first.signature);
    const L = 2n ** 252n + 27742317777372353535851937790883648493n;
    let S = 0n;
    for (let i = 63; i >= 32; i--) S = (S << 8n) | BigInt(sig[i]);
    let S2 = S + L;
    const twin = Uint8Array.from(sig);
    for (let i = 32; i < 64; i++) { twin[i] = Number(S2 & 0xffn); S2 >>= 8n; }
    expect((await loginHandler({ ...first, signature: bs58.encode(twin) }, deps)).status).toBe(401);
  });

  it("returns 401 for a bad signature", async () => {
    expect((await loginHandler({ ...signed(alice), signature: signed(bob).signature }, deps)).status).toBe(401);
  });

  it("returns 401 for a signature older than 2 minutes", async () => {
    expect((await loginHandler(signed(alice, new Date(now.getTime() - 3 * 60_000)), deps)).status).toBe(401);
  });
});

describe("rule mode boundaries", () => {
  it("creates practice rules without a funded Phoenix account", async () => {
    position = new Error("No Phoenix account");
    expect(await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, mode: "practice", action: { kind: "open_long", notionalUsdc: 10 } } }, deps)).toMatchObject({ status: 201, body: { mode: "practice" } });
  });
  it("creates alert rules without a Phoenix position", async () => {
    position = new Error("No Phoenix account");
    expect(await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, mode: "alert", action: { kind: "notify" } } }, deps)).toMatchObject({ status: 201, body: { mode: "alert" } });
  });
  it.each(["live", "practice", "invalid"])("rejects a notification action in %s mode", async mode => {
    expect((await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, mode, action: { kind: "notify" } } }, deps)).status).toBe(400);
  });
  it("rejects a trade action in alert mode", async () => {
    expect((await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, mode: "alert" } }, deps)).status).toBe(400);
  });
});

it("persists a valid expiry and refuses to re-arm after expiry", async () => {
  const future = new Date(now.getTime() + 3600000);
  const created = await createRuleHandler(walletOf(alice), { rule: { ...ruleBody, mode: "practice", expiresAt: future.toISOString() } }, deps);
  expect(created).toMatchObject({ status: 201, body: { expiresAt: future } });
  const id = (created.body as { id: string }).id;
  await deps.repo.setStatus(id, "paused");
  const res = await patchRuleHandler(walletOf(alice), id, { status: "armed" }, { ...deps, now: () => new Date(future.getTime() + 1) });
  expect(res.status).toBe(400);
  expect((await deps.repo.getRule(id))?.status).toBe("paused");
});

describe("current source verification before arming", () => {
  it("rejects a stale snapshot even if its status still says open", async () => {
    markets = [{ ...openMarket, fetchedAt: new Date(now.getTime() - 61000) }];
    expect((await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps)).status).toBe(503);
    expect(await deps.repo.listRules(walletOf(alice))).toHaveLength(0);
  });
  it("rejects an open source market after its closing time", async () => {
    markets = [{ ...openMarket, closesAt: new Date(now.getTime() - 1).toISOString() }];
    expect((await createRuleHandler(walletOf(alice), { rule: ruleBody }, deps)).status).toBe(400);
  });
});

it("rechecks the source before re-arming a paused rule", async () => {
  const created=await createRuleHandler(walletOf(alice),{rule:ruleBody},deps);
  const id=(created.body as {id:string}).id;
  await deps.repo.setStatus(id,"paused");
  markets=[{...openMarket,closesAt:new Date(now.getTime()-1).toISOString()}];
  expect((await patchRuleHandler(walletOf(alice),id,{status:"armed"},deps)).status).toBe(400);
  expect((await deps.repo.getRule(id))?.status).toBe("paused");
  markets=[openMarket];
  expect((await patchRuleHandler(walletOf(alice),id,{status:"armed"},deps)).status).toBe(200);
});
