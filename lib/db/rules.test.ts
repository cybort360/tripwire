import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import type { MarketSnapshot } from "../types";
import { createRepo, type Repo } from "./rules";
import * as schema from "./schema";

const snap: MarketSnapshot = { marketId: "m1", status: "closed", result: "yes", yesProb: null, fetchedAt: new Date("2026-12-04T21:40:21Z") };

const newRule = (wallet = "W1") => ({
  ownerWallet: wallet,
  marketId: "m1",
  marketTitle: "Bitcoin Up/Down (5m) · Up",
  trigger: { kind: "resolves_yes" as const },
  symbol: "SOL",
  action: { kind: "open_long" as const, notionalUsdc: 10 },
});

let repo: Repo;

beforeEach(async () => {
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  repo = createRepo(db);
  await repo.upsertUser("W1", true);
  await repo.upsertUser("W2", true);
});

describe("rule repository", () => {
  it("creates a rule as armed", async () => {
    const r = await repo.createRule(newRule());
    expect(r).toMatchObject({ status: "armed", symbol: "SOL", trigger: { kind: "resolves_yes" } });
    expect(await repo.listRules("W1")).toHaveLength(1);
  });

  it("claims an armed rule exactly once", async () => {
    const r = await repo.createRule(newRule());
    expect(await repo.claimRule(r.id)).toBe(true);
    expect(await repo.claimRule(r.id)).toBe(false);
  });

  it("lets only one of two concurrent claims win", async () => {
    const r = await repo.createRule(newRule());
    const results = await Promise.all([repo.claimRule(r.id), repo.claimRule(r.id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("records a fire with its signature when finished", async () => {
    const r = await repo.createRule(newRule());
    await repo.claimRule(r.id);
    await repo.finishRule(r.id, "fired", { snapshot: snap, txSignature: "sig123" });
    const fires = await repo.listFires("W1");
    expect(fires).toHaveLength(1);
    expect(fires[0]).toMatchObject({ txSignature: "sig123", error: null, rule: { id: r.id, status: "fired" } });
    expect(fires[0].marketSnapshot.result).toBe("yes");
  });

  it("lists only armed rules for the worker", async () => {
    const a = await repo.createRule(newRule());
    const b = await repo.createRule(newRule());
    await repo.setStatus(b.id, "paused");
    expect((await repo.listArmed()).map((r) => r.id)).toEqual([a.id]);
  });

  it("pauses only the given wallet's armed rules", async () => {
    const mine = await repo.createRule(newRule("W1"));
    const theirs = await repo.createRule(newRule("W2"));
    await repo.pauseAllForWallet("W1");
    expect((await repo.listRules("W1"))[0].status).toBe("paused");
    expect((await repo.listRules("W2"))[0].id).toBe(theirs.id);
    expect((await repo.listRules("W2"))[0].status).toBe("armed");
    expect(mine.id).not.toBe(theirs.id);
  });

  it("ensureUser creates a new user and leaves an existing one unchanged", async () => {
    await repo.ensureUser("W3");
    await repo.createRule(newRule("W3"));
    await repo.ensureUser("W1");
    expect(await repo.getUser("W1")).toMatchObject({ delegated: true });
    expect(await repo.getUser("W3")).toMatchObject({ delegated: false });
  });

  it("can re-arm a paused rule but never a fired one", async () => {
    const r = await repo.createRule(newRule());
    await repo.setStatus(r.id, "paused");
    await repo.setStatus(r.id, "armed");
    expect((await repo.listRules("W1"))[0].status).toBe("armed");

    await repo.claimRule(r.id);
    await repo.finishRule(r.id, "fired", { snapshot: snap, txSignature: "s" });
    await repo.setStatus(r.id, "armed");
    expect((await repo.listRules("W1"))[0].status).toBe("fired");
  });
});

describe("odds hold clock", () => {
  it("records and clears when the odds first crossed", async () => {
    const r = await repo.createRule(newRule());
    expect(r.oddsMetSince).toBeNull();
    const t = new Date("2026-12-04T22:00:00Z");
    await repo.setOddsMetSince(r.id, t);
    expect((await repo.getRule(r.id))?.oddsMetSince).toEqual(t);
    await repo.setOddsMetSince(r.id, null);
    expect((await repo.getRule(r.id))?.oddsMetSince).toBeNull();
  });

  it("starts a re-armed rule's clock from scratch", async () => {
    const r = await repo.createRule(newRule());
    await repo.setOddsMetSince(r.id, new Date("2026-12-04T22:00:00Z"));
    await repo.setStatus(r.id, "paused");
    await repo.setStatus(r.id, "armed");
    expect((await repo.getRule(r.id))?.oddsMetSince).toBeNull();
  });
});

describe("consumeSignature", () => {
  it("accepts a signature once and refuses it after", async () => {
    expect(await repo.consumeSignature("sigA")).toBe(true);
    expect(await repo.consumeSignature("sigA")).toBe(false);
    expect(await repo.consumeSignature("sigB")).toBe(true);
  });
});

describe("saved practice accounts and monitoring", () => {
  it("saves a simulated fill once and rolls back a repeated attempt", async () => {
    const r = await repo.createRule({ ...newRule(), mode: "practice" });
    await repo.claimRule(r.id);
    await repo.simulateRule(r, snap, async () => ({ price: 200, baseStep: 0.001 }));
    expect((await repo.getPractice("W1")).positions.SOL.base).toBe(0.05);
    await expect(repo.simulateRule(r, snap, async () => ({ price: 200, baseStep: 0.001 }))).rejects.toThrow();
    expect((await repo.getPractice("W1")).positions.SOL.base).toBe(0.05);
    expect(await repo.listFires("W1")).toHaveLength(1);
    expect((await repo.listFires("W1"))[0]).toMatchObject({ state: "simulated", txSignature: null });
  });
  it("applies personal limits to practice fills", async () => {
    await repo.saveLimits("W1", { maxTotalNotionalUsdc: 5, maxLeverage: 1, openSlippage: 0.005, closeSlippage: 0.01 });
    const r = await repo.createRule({ ...newRule(), mode: "practice" });
    await expect(repo.simulateRule(r, snap, async () => ({ price: 200, baseStep: 0.001 }))).rejects.toThrow("limit");
    expect(await repo.getPractice("W1")).toEqual({ balance: 1000, positions: {} });
  });
  it("allows only one monitoring owner until its lease expires", async () => {
    const at = new Date();
    expect(await repo.acquireMonitor("first", at, false)).toBe(true);
    expect(await repo.acquireMonitor("second", at, true)).toBe(false);
    expect(await repo.acquireMonitor("second", new Date(at.getTime() + 90_001), true)).toBe(true);
    expect(await repo.renewMonitor("first")).toBe(false);
    await repo.finishMonitor("first", "old worker error");
    expect((await repo.monitorStatus())?.lastError).toBeNull();
  });
  it("releases the owner's lease for immediate worker replacement", async () => {
    const at = new Date();
    expect(await repo.acquireMonitor("first", at, false)).toBe(true);
    await repo.releaseMonitor("first");
    expect(await repo.acquireMonitor("second", new Date(), false)).toBe(true);
    await repo.releaseMonitor("first");
    expect(await repo.renewMonitor("second")).toBe(true);
  });
  it("keeps a saved signature when reconciliation changes its outcome", async () => {
    const r = await repo.createRule(newRule());
    await repo.claimRule(r.id);
    await repo.recordSubmission(r.id, snap, { signature: "saved", lastValidBlockHeight: "99" });
    expect(await repo.hasUnresolvedLive("W1")).toBe(true);
    await repo.finishRule(r.id, "unconfirmed", { snapshot: snap, error: "RPC unavailable" });
    expect((await repo.pendingExecutions())[0].fire.txSignature).toBe("saved");
    await repo.finishRule(r.id, "fired", { snapshot: snap, txSignature: "saved", state: "confirmed" });
    expect(await repo.pendingExecutions()).toHaveLength(0);
    expect(await repo.hasUnresolvedLive("W1")).toBe(false);
    expect(await repo.listFires("W1")).toHaveLength(1);
  });
  it("pauses only live rules after delegation is removed", async () => {
    await repo.createRule(newRule());
    await repo.createRule({ ...newRule(), mode: "practice" });
    await repo.pauseLiveForWallet("W1");
    expect((await repo.listRules("W1")).find(r => r.mode === "practice")?.status).toBe("armed");
    expect((await repo.listRules("W1")).find(r => r.mode === "live")?.status).toBe("paused");
  });
});

it("never moves the alert read marker backwards", async () => {
  const earlier = new Date("2026-12-07T10:00:00Z"), later = new Date("2026-12-07T11:00:00Z");
  await repo.acknowledgeAlerts("W1", later);
  await repo.acknowledgeAlerts("W1", earlier);
  expect((await repo.getUser("W1"))?.alertsSeenAt).toEqual(later);
});

it("blocks live orders for legacy uncertain activity even if the old rule says failed", async () => {
  const r = await repo.createRule(newRule());
  await repo.finishRule(r.id, "failed", { snapshot: snap, state: "unconfirmed", error: "Legacy confirmation timeout" });
  expect(await repo.hasUnresolvedLive("W1")).toBe(true);
  expect(await repo.hasUnresolvedLive("W2")).toBe(false);
});
