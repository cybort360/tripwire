"use client";
import { useState, type FormEvent } from "react";
import { readApiJson } from "@/lib/client/http";
import type { Limits } from "@/lib/plan-order";

export function PersonalLimits({ limits, onSaved }: { limits: Limits; onSaved: (limits: Limits) => void }) {
  const [draftOverride, setDraft] = useState<Limits | null>(null);
  const draft = draftOverride ?? limits;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(null); setMessage(null);
    try {
      const res = await fetch("/api/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      const body = await readApiJson<Limits>(res, "Unable to save limits.");
      onSaved(body); setDraft(null); setMessage("Limits saved. Applied before each new order.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save limits."); } finally { setBusy(false); }
  }
  return <section className="personal-limits"><h4>Your trading limits</h4><form onSubmit={save}><p className="field-help">Applies to practice and live orders. Lower limits leave existing positions unchanged.</p><div className="field-grid">
    <div><label className="field-label" htmlFor="limit-exposure">Total exposure ($)</label><input className="field numeric" id="limit-exposure" type="number" min={1} max={50} step={0.01} required value={draft.maxTotalNotionalUsdc} onChange={e => setDraft({ ...draft, maxTotalNotionalUsdc: Number(e.target.value) })}/></div>
    <div><label className="field-label" htmlFor="limit-leverage">Maximum leverage</label><input className="field numeric" id="limit-leverage" type="number" min={1} max={3} step={0.1} required value={draft.maxLeverage} onChange={e => setDraft({ ...draft, maxLeverage: Number(e.target.value) })}/></div>
    <div><label className="field-label" htmlFor="limit-open">Open price limit (%)</label><input className="field numeric" id="limit-open" type="number" min={0.1} max={1} step={0.1} required value={Number((draft.openSlippage * 100).toFixed(4))} onChange={e => setDraft({ ...draft, openSlippage: Number(e.target.value) / 100 })}/></div>
    <div><label className="field-label" htmlFor="limit-close">Close price limit (%)</label><input className="field numeric" id="limit-close" type="number" min={0.1} max={3} step={0.1} required value={Number((draft.closeSlippage * 100).toFixed(4))} onChange={e => setDraft({ ...draft, closeSlippage: Number(e.target.value) / 100 })}/></div>
    </div><button className="quiet" disabled={busy}>{busy ? "Saving…" : "Save limits"}</button>{error && <p className="inline-error" role="alert">{error}</p>}{message && <p className="field-help" role="status">{message}</p>}</form></section>;
}
