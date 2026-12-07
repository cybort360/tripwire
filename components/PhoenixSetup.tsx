"use client";

import { useState } from "react";
import { useWallet } from "@/lib/client/wallet";
import { Permission, type DelegationState } from "./Permission";
import { Icon } from "./Icon";

export function PhoenixSetup({ signedIn, onSignedIn, state, onRefresh, collateral }: { signedIn: boolean; onSignedIn: () => void; state: DelegationState | null; onRefresh: () => Promise<DelegationState | null>; collateral: number | null }) {
  const { address, signIn, openWalletPicker } = useWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<{ time: string; message: string } | null>(null);
  const ready = !!address && signedIn && state?.delegated && !state.error;
  const step = !address || !signedIn ? 1 : state?.hasPhoenixAccount !== true || state.error ? 2 : 3;
  async function login() {
    setBusy(true); setError(null);
    try { await signIn(); onSignedIn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function refresh() {
    if (busy) return;
    setBusy(true); setError(null); setChecked(null);
    try {
      const result = await onRefresh();
      if (!result || result.error || result.hasPhoenixAccount === null) {
        throw new Error(result?.error ?? "Account check unavailable. Please retry.");
      }
      setChecked({
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        message: !result.hasPhoenixAccount
          ? `No on-chain Phoenix trading account found for this wallet at subaccount #${result.subaccountIndex ?? 0}. Fund Phoenix using your connected Tripwire wallet, then recheck.`
          : result.delegated ? "Phoenix account verified. Trading permission is enabled." : "Phoenix account found. Approve trading permission below to finish setup.",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account check unavailable. Please retry.");
    } finally { setBusy(false); }
  }
  return <section className={`phoenix-setup ${ready ? "ready" : ""}`} aria-label="Phoenix setup">
    {ready ? <div className="setup-ready-heading"><Icon name="check"/><div><h3>Phoenix connected</h3><p>Subaccount #{state.subaccountIndex ?? 0} · Trading enabled</p></div></div> : <><div className="setup-title"><Icon name="shield"/><h3>Set up your trading account</h3><span>{step} of 3</span></div><ol className="setup-steps" aria-label="Setup progress">{["Wallet", "Phoenix", "Permission"].map((label, i) => <li key={label} className={i + 1 < step ? "complete" : i + 1 === step ? "current" : ""} aria-current={i + 1 === step ? "step" : undefined}><span>{i + 1 < step ? <Icon name="check"/> : i + 1}</span>{label}</li>)}</ol></>}
    <div className="setup-content">
      {ready ? <>{collateral !== null && collateral <= 0 && <div className="inline-caution"><p>Fund your Phoenix account using the same wallet connected to Tripwire.</p><a href="https://phoenix.trade" target="_blank" rel="noreferrer">Fund this wallet’s account on Phoenix<Icon name="external"/></a></div>}<p className="setup-permission-note">Manage trading permission below. Withdrawal access is excluded.</p></> : !address ? <div className="setup-body"><h4>Connect a Solana wallet</h4><p>Choose your wallet, then connect the same account on Phoenix.</p><button onClick={openWalletPicker}><Icon name="wallet"/>Choose wallet</button></div> : !signedIn ? <div className="setup-body"><h4>Sign in with your connected wallet</h4><p>Approve a sign-in message. This step has no transaction fee and grants no trading permission.</p><button onClick={() => void login()} disabled={busy}>{busy ? "Approve in your wallet…" : "Sign in to continue"}</button></div> : !state ? <p className="field-help" role="status">Checking your Phoenix account…</p> : state.error ? <div className="setup-body"><h4>Account check unavailable</h4><p>{state.error}</p><button className="quiet" onClick={() => void refresh()} disabled={busy}><Icon name="refresh"/>{busy ? "Checking…" : "Retry account check"}</button></div> : !state.hasPhoenixAccount ? <div className="setup-body"><h4>Set up and fund your Phoenix account</h4><p>Fund your Phoenix account using the same wallet connected to Tripwire.</p><ol className="phoenix-instructions"><li>Open Phoenix and connect <strong>{address.slice(0, 4)}…{address.slice(-4)}</strong>.</li><li>{(state.subaccountIndex ?? 0) === 0 ? "Deposit funds into your Phoenix account." : `Select subaccount #${state.subaccountIndex} and add collateral.`}</li><li>Return to Tripwire and recheck your account.</li></ol><div className="setup-links"><a className="button" href="https://phoenix.trade" target="_blank" rel="noreferrer">Open Phoenix<Icon name="external"/></a><button className="quiet" onClick={() => void refresh()} disabled={busy}><Icon name="refresh"/>{busy ? "Checking…" : "Recheck Phoenix account"}</button></div><p className="setup-fineprint">Use this wallet on Phoenix. Account status refreshes when you return.<code className="setup-wallet-address">{address}</code></p></div> : <div className="setup-body"><h4>Enable trading for your rules</h4><p>Approve one permission transaction for Phoenix subaccount #{state.subaccountIndex ?? 0}. Tripwire submits trades when your rules match. Withdrawals are excluded.</p></div>}
    </div>
    {address && signedIn && <Permission state={state} onChange={onRefresh}/>}
    <div role="status" aria-live="polite" aria-atomic="true">{checked && <div className="setup-check-result"><p>{checked.message}</p><span>Checked at {checked.time}</span></div>}</div>
    {error && <p className="inline-error" role="alert">{error}</p>}
  </section>;
}
