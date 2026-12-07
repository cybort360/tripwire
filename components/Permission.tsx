"use client";

import { useEffect, useRef, useState } from "react";
import { useWallet } from "@/lib/client/wallet";
import { Icon } from "./Icon";

export interface DelegationState {
  delegated: boolean;
  bot: string;
  hasPhoenixAccount: boolean | null;
  subaccountIndex?: number;
  error?: string;
}
export function Permission({ state, onChange }: { state: DelegationState | null; onChange: () => Promise<DelegationState | null> }) {
  const { address, signAndSend } = useWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ signature: string; delegated: boolean } | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const unresolved = !!submitted && (state?.hasPhoenixAccount !== true || !!state?.error || state.delegated !== submitted.delegated);
  async function run(action: "delegate" | "revoke") {
    if (!address || busy || unresolved) return;
    setBusy(true); setError(null); setSubmitted(null);
    try {
      const res = await fetch("/api/delegation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: address, action }) });
      const body = await res.json();
      if (!res.ok || !body.tx) throw new Error(body.error ?? "Unable to prepare the permission transaction.");
      const signature = await signAndSend(body.tx);
      if (!mounted.current) return;
      const expected = action === "delegate";
      setSubmitted({ signature, delegated: expected });
      for (let i = 0; i < 12 && mounted.current; i++) {
        const next = await onChange();
        if (!mounted.current) return;
        if (next && !next.error && next.hasPhoenixAccount === true && next.delegated === expected) return;
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      if (mounted.current) setError("Transaction submitted. Permission is not verified yet. Recheck status before another transaction.");
    } catch (e) { if (mounted.current) setError((e as Error).message); } finally { if (mounted.current) setBusy(false); }
  }
  if (state?.hasPhoenixAccount !== true && !submitted) return null;
  return <div className="permission-control">
    <div className="permission-actions"><button className={state?.delegated ? "quiet" : ""} disabled={busy || unresolved || state?.hasPhoenixAccount !== true || !!state?.error} onClick={() => void run(state?.delegated ? "revoke" : "delegate")}><Icon name="shield" />{busy ? submitted ? "Verifying permission…" : "Confirm in your wallet…" : state?.delegated ? "Revoke trading permission" : "Enable Phoenix trading"}</button>{!busy && <button className="quiet" onClick={() => void onChange()}><Icon name="refresh" />Recheck status</button>}</div>
    {error && <p className="inline-error" role="alert">{error}</p>}
    {submitted && <a className="transaction-link" href={`https://solscan.io/tx/${submitted.signature}`} target="_blank" rel="noreferrer">{unresolved ? "Check submitted transaction" : "View permission transaction"}<Icon name="external" /></a>}
  </div>;
}
