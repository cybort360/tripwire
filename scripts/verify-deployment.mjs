import assert from "node:assert/strict";
import nacl from "tweetnacl";
import bs58 from "bs58";

const base = process.argv[2];
if (!base || !/^https:\/\//.test(base)) throw new Error("Pass the public HTTPS deployment URL.");
const key = nacl.sign.keyPair();
const wallet = bs58.encode(key.publicKey);
let cookie;
async function api(path, options = {}) {
  const response = await fetch(new URL(path, base), {
    ...options,
    signal: AbortSignal.timeout(45_000),
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...options.headers },
  });
  const data = await response.json();
  assert.ok(response.ok, `${path}: HTTP ${response.status}: ${JSON.stringify(data)}`);
  return { response, data };
}
const root = await fetch(base);
assert.equal(root.status, 200);
console.log("Public homepage: HTTP 200");
const message = `tripwire:${wallet}:${Math.floor(Date.now() / 60_000)}`;
const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), key.secretKey));
const login = await api("/api/session", { method: "POST", body: JSON.stringify({ wallet, message, signature }) });
const setCookie = login.response.headers.get("set-cookie");
assert.match(setCookie, /HttpOnly/);
assert.match(setCookie, /Secure/);
cookie = setCookie.split(";")[0];
assert.equal((await api("/api/session")).data.wallet, wallet);
console.log("Unfunded test-wallet login and secure session: passed");
const featured = await api("/api/markets/featured");
assert.equal(featured.response.headers.get("cache-control"), "no-store");
const choice = featured.data.find(m => m.yesProb > 0.05 && m.yesProb < 0.95 && Date.parse(m.closesAt) > Date.now());
assert.ok(choice, "No current market available for verification");
const live = (await api(`/api/markets/live?ids=${encodeURIComponent(choice.marketId)}`)).data[choice.marketId];
assert.equal(live.status, "open");
assert.equal(live.result, null);
assert.ok(Date.now() - Date.parse(live.fetchedAt) < 60_000);
console.log(`Fresh Jupiter market: ${choice.marketId}`);
const practice = (await api("/api/practice?symbol=SOL")).data;
assert.equal(practice.balance, 1000);
assert.ok(practice.markPrice > 0);
console.log("Virtual starting balance and Phoenix quote: passed");
const trigger = live.yesProb >= 0.5 ? { kind: "odds_above", pct: 1 } : { kind: "odds_below", pct: 99 };
const ids = [];
for (const mode of ["practice", "alert"]) {
  const rule = { marketId: choice.marketId, marketTitle: choice.title, mode, trigger, symbol: "SOL", action: mode === "alert" ? { kind: "notify" } : { kind: "open_long", notionalUsdc: 5 }, expiresAt: new Date(Date.now() + 600_000).toISOString() };
  const created = (await api("/api/rules", { method: "POST", body: JSON.stringify({ rule }) })).data;
  ids.push(created.id);
}
assert.equal((await api("/api/rules")).data.length, 2);
console.log("Practice and alert rules persisted");
try {
  for (let attempt = 0; attempt < 16; attempt++) {
    const status = (await api("/api/status")).data;
    assert.equal(status.liveEnabled, false);
    const fires = (await api("/api/fires")).data;
    if (ids.every(id => fires.some(f => f.ruleId === id))) {
      assert.ok(fires.some(f => f.state === "simulated"));
      assert.ok(fires.some(f => f.state === "alert"));
      assert.ok((await api("/api/alerts")).data.unread >= 1);
      const filled = (await api("/api/practice?symbol=SOL")).data;
      assert.ok(filled.positions.SOL.base > 0);
      console.log("Daemon processed both rules: simulated fill, position, and unread alert verified");
      console.log(JSON.stringify({ wallet, marketId: choice.marketId, ruleIds: ids, monitor: status.state, liveEnabled: false }));
      process.exitCode = 0;
      break;
    }
    if (attempt === 15) throw new Error(`Rules did not complete. Monitor state: ${status.state}`);
    await new Promise(resolve => setTimeout(resolve, 10_000));
  }
} finally {
  await api("/api/rules/pause-all", { method: "POST" });
  await api("/api/session", { method: "DELETE" });
}
