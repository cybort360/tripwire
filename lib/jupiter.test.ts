import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchMarkets, searchEvents, toSnapshot } from "./jupiter";

const at = new Date("2026-12-04T21:40:00Z");
const closeTime = Math.floor(at.getTime() / 1000) + 3600;
const closesAt = new Date(closeTime * 1000).toISOString();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("toSnapshot", () => {
  it("turns micro-USD YES prices into a 0..1 midpoint", () => {
    const s = toSnapshot(
      { marketId: "POLY-1", status: "open", result: null, closeTime, pricing: { buyYesPriceUsd: 850000, sellYesPriceUsd: 849000 } },
      at,
    );
    expect(s).toEqual({ marketId: "POLY-1", status: "open", result: null, yesProb: 0.8495, fetchedAt: at, closesAt });
  });

  it("gives null odds when the market has no pricing (Forecast rounds)", () => {
    const s = toSnapshot({ marketId: "BISON-x-UP", status: "closed", lifecycleStatus: "settled", result: "no", pricing: null }, at);
    expect(s).toMatchObject({ status: "closed", result: "no", yesProb: null });
  });

  it("maps cancelled and unknown statuses", () => {
    expect(toSnapshot({ marketId: "a", status: "cancelled", result: null }, at).status).toBe("cancelled");
    expect(toSnapshot({ marketId: "a", status: "resolving", result: null }, at).status).toBe("closed");
  });
});

describe("fetchMarkets", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.JUP_API_KEY;
  });

  it("skips a market whose request fails, keeping the others", async () => {
    const f = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith("/markets/b") ? json({ error: "boom" }, 500) : json({ marketId: "a", status: "open", result: null }),
    );
    const p = fetchMarkets(["a", "b"], f as typeof fetch);
    await vi.runAllTimersAsync();
    const out = await p;
    expect([...out.keys()]).toEqual(["a"]);
  });

  it("skips a market whose request throws", async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith("/markets/b")) throw new Error("network down");
      return json({ marketId: "a", status: "open", result: null });
    });
    const p = fetchMarkets(["a", "b"], f as typeof fetch);
    await vi.runAllTimersAsync();
    expect([...(await p).keys()]).toEqual(["a"]);
  });

  it("spaces keyless requests at least 2100 ms apart", async () => {
    const times: number[] = [];
    const f = vi.fn(async () => {
      times.push(Date.now());
      return json({ marketId: "a", status: "open", result: null });
    });
    const p = fetchMarkets(["a", "b", "c"], f as typeof fetch);
    await vi.runAllTimersAsync();
    await p;
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(2100);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(2100);
  });

  it("sends x-api-key only when JUP_API_KEY is set", async () => {
    const f = vi.fn(async () => json({ marketId: "a", status: "open", result: null }));
    await fetchMarkets(["a"], f as typeof fetch);
    expect((f.mock.calls[0] as unknown[])[1]).toMatchObject({ headers: {} });

    process.env.JUP_API_KEY = "k";
    await fetchMarkets(["a"], f as typeof fetch);
    expect((f.mock.calls[1] as unknown[])[1]).toMatchObject({ headers: { "x-api-key": "k" } });
  });
});

describe("searchEvents", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at); });
  afterEach(() => vi.useRealTimers());
  it("returns events with their markets and odds", async () => {
    const f = vi.fn(async () =>
      json({
        data: [
          {
            eventId: "POLY-9",
            metadata: { title: "Core CPI MoM - November 2026" },
            markets: [{ marketId: "POLY-91", title: "0.3%", status: "open", closeTime, pricing: { buyYesPriceUsd: 400000, sellYesPriceUsd: 370000 } }],
          },
        ],
      }),
    );
    const out = await searchEvents("cpi", f as typeof fetch);
    expect(out).toEqual([
      { eventId: "POLY-9", title: "Core CPI MoM - November 2026", markets: [{ marketId: "POLY-91", title: "0.3%", yesProb: 0.385, status: "open", result: null, closesAt, opensAt: null, checkedAt: at.toISOString() }] },
    ]);
    expect(String((f.mock.calls[0] as unknown[])[0])).toContain("query=cpi");
  });
});

describe("liveForecastMarkets", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at); });
  afterEach(() => vi.useRealTimers());
  it("lists live BTC 5-minute rounds as Up/Down markets with their close time", async () => {
    const { liveForecastMarkets } = await import("./jupiter");
    const f = vi.fn(async () =>
      json({
        data: [
          {
            eventId: "BISON-x",
            metadata: { title: "Bitcoin Up/Down (5m)" },
            markets: [
              { marketId: "BISON-x-DOWN", title: "Down", status: "open", closeTime },
              { marketId: "BISON-x-UP", title: "Up", status: "open", closeTime },
            ],
          },
        ],
      }),
    );
    expect(await liveForecastMarkets(f as typeof fetch)).toEqual([
      { marketId: "BISON-x-DOWN", title: "Bitcoin Up/Down (5m) · Down", closesAt: new Date(closesAt), checkedAt: at.toISOString() },
      { marketId: "BISON-x-UP", title: "Bitcoin Up/Down (5m) · Up", closesAt: new Date(closesAt), checkedAt: at.toISOString() },
    ]);
    const url = String((f.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("provider=bisonfi");
    expect(url).toContain("filter=live");
    expect(url).toContain("tag=5m");
  });
});

describe("source freshness safeguards", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete process.env.JUP_API_KEY; });
  it("drops expired, resolved, inactive, future and undated markets despite open flags", async () => {
    const active = { marketId: "current", title: "Current", status: "open", result: null, closeTime };
    const f = vi.fn(async () => json({ data: [
      { eventId: "active", metadata: {title:"Current event"}, markets: [active, {...active,marketId:"expired",closeTime:at.getTime()/1000-1}, {...active,marketId:"resolved",result:"yes"}, {...active,marketId:"future",openTime:at.getTime()/1000+60}, {...active,marketId:"undated",closeTime:null}] },
      { eventId: "inactive", isActive:false, markets:[active] },
    ] }));
    const events = await searchEvents("query", f as typeof fetch);
    expect(events.flatMap(e=>e.markets.map(m=>m.marketId))).toEqual(["current"]);
    expect((f.mock.calls[0] as unknown[])[1]).toMatchObject({cache:"no-store",headers:{"cache-control":"no-cache"}});
  });
  it.each<Record<string,string>>([{age:"61"},{date:new Date(at.getTime()-61000).toUTCString()}])("rejects aged upstream responses: %o", async headers => {
    const f = vi.fn(async () => new Response(JSON.stringify({marketId:"a",status:"open",closeTime}), {headers}));
    expect(await fetchMarkets(["a"],f as typeof fetch)).toEqual(new Map());
  });
  it("keeps current final results for existing rules while blocking expired odds", () => {
    const snapshot=toSnapshot({marketId:"a",status:"open",closeTime:at.getTime()/1000-1,result:"yes"},at);
    expect(snapshot).toMatchObject({status:"closed",result:"yes"});
  });
  it("does not turn missing or invalid prices into zero-percent odds", () => {
    for(const pricing of [{buyYesPriceUsd:null,sellYesPriceUsd:0},{buyYesPriceUsd:-1,sellYesPriceUsd:2},{buyYesPriceUsd:1000001,sellYesPriceUsd:2}]) expect(toSnapshot({marketId:"a",status:"open",closeTime,pricing},at).yesProb).toBeNull();
  });
  it("shares concurrent reads of the same live source endpoint", async () => {
    process.env.JUP_API_KEY="test";
    const f=vi.fn(async()=>json({marketId:"shared",status:"open",closeTime}));
    vi.stubGlobal("fetch",f);
    const [a,b]=await Promise.all([fetchMarkets(["shared"]),fetchMarkets(["shared"])]);
    expect(f).toHaveBeenCalledOnce();expect(a.has("shared")).toBe(true);expect(b.has("shared")).toBe(true);
  });
});
