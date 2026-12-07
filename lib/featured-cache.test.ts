import { describe, expect, it } from "vitest";
import type { FeaturedMarket } from "./featured";
import { createFeaturedCache } from "./featured-cache";
const market = (id: string): FeaturedMarket => ({ marketId: id, title: id, yesProb: 0.4 });
function setup(results: (FeaturedMarket[] | Error)[]) {
  let now = 0, calls = 0;
  const pending: (() => void)[] = [];
  const load = () => new Promise<FeaturedMarket[]>((resolve, reject) => { const result = results[Math.min(calls++, results.length - 1)]; pending.push(() => result instanceof Error ? reject(result) : resolve(result)); });
  const cache = createFeaturedCache({ load, ttlMs: 1000, now: () => now });
  const flush = async () => { while (pending.length) pending.shift()!(); await new Promise(resolve => setTimeout(resolve, 0)); };
  return { cache, flush, calls: () => calls, advance: (ms: number) => { now += ms; } };
}
describe("current featured cache", () => {
  it("shares a bounded fresh result between concurrent callers", async () => {
    const s = setup([[market("a")]]);
    const both = Promise.all([s.cache.get(), s.cache.get(), s.cache.warm()]);
    await s.flush(); await both;
    expect(await s.cache.get()).toEqual([market("a")]); expect(s.calls()).toBe(1);
  });
  it("waits for refresh at expiry rather than returning the stale list", async () => {
    const s = setup([[market("a")], [market("b")]]);
    const first = s.cache.get(); await s.flush(); await first; s.advance(1000);
    let settled = false;
    const refresh = s.cache.get().then(value => { settled = true; return value; });
    await Promise.resolve(); expect(settled).toBe(false);
    await s.flush(); expect(await refresh).toEqual([market("b")]);
  });
  it("does not extend stale data after an upstream failure", async () => {
    const s = setup([[market("a")], new Error("source down")]);
    const first = s.cache.get(); await s.flush(); await first; s.advance(1000);
    const failed = expect(s.cache.get()).rejects.toThrow("unavailable"); await s.flush(); await failed;
    expect(s.cache.checkedAt()).toBe(new Date(0).toISOString());
  });
  it("replaces a previous list with a verified empty result", async () => {
    const s = setup([[market("a")], []]);
    const first = s.cache.get(); await s.flush(); await first; s.advance(1001);
    const empty = s.cache.get(); await s.flush(); expect(await empty).toEqual([]);
    expect(await s.cache.get()).toEqual([]);
  });
  it("reports initial source failures instead of claiming no markets exist", async () => {
    const s = setup([new Error("source down")]);
    const failed = expect(s.cache.get()).rejects.toThrow("unavailable"); await s.flush(); await failed;
  });
  it("removes a market at its deadline while the cache is otherwise fresh", async () => {
    const s = setup([[{ ...market("a"), closesAt: new Date(500).toISOString() }]]);
    const first = s.cache.get(); await s.flush(); expect(await first).toHaveLength(1); s.advance(500);
    expect(await s.cache.get()).toEqual([]);
  });
});
