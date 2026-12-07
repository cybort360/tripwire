// Throwaway spike: poll one Jupiter market until it resolves; log status/result/prices timing.
const id = process.argv[2];
const base = "https://api.jup.ag/prediction/v1";
const t0 = Date.now();
for (let i = 0; i < 60; i++) {
  const r = await fetch(`${base}/markets/${id}`);
  const j = await r.json().catch(() => ({}));
  const m = j.data ?? j;
  console.log(new Date().toISOString(), r.status, m.status, m.lifecycleStatus, "result=", m.result, "pricing=", JSON.stringify(m.pricing ?? null), "closeTime=", m.closeTime);
  if (m.result) { console.log("resolved after close by", Math.round(Date.now()/1000 - m.closeTime), "s"); break; }
  await new Promise(s => setTimeout(s, 10_000));
}
