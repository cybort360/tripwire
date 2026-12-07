"use client";

import { useState } from "react";
import { useWallet } from "@/lib/client/wallet";
import { Icon } from "./Icon";
import { SelectField } from "./SelectField";

export function WalletControls({ signedIn, onSignedIn }: { signedIn: boolean; onSignedIn: () => void }) {
  const { address, walletName, accounts, selectAccount, openWalletPicker, disconnect, signIn } = useWallet();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="wallet-controls">
    {!address && <button onClick={openWalletPicker}><Icon name="wallet" />Connect wallet</button>}
    {address && !signedIn && <button disabled={busy} onClick={() => void run(async () => { await signIn(); onSignedIn(); })}>{busy ? "Waiting for wallet…" : "Sign in"}</button>}
    {address && <details className="wallet-menu"><summary><Icon name="wallet" /><span>{address.slice(0, 4)}…{address.slice(-4)}</span><Icon name="chevron" /></summary><div className="wallet-popover"><p>{walletName}</p><p className="hint">{signedIn ? "Signed in · 24-hour session" : "Connected · Sign-in required"}</p>{accounts.length > 1 && <><label className="field-label" htmlFor="wallet-account">Wallet account</label><SelectField id="wallet-account" label="Wallet account" value={address} disabled={busy} onValueChange={value => void run(() => selectAccount(value))} options={accounts.map(a => ({ value: a.address, label: a.label ?? `${a.address.slice(0, 4)}…${a.address.slice(-4)}`, description: a.address }))}/></>}<button className="quiet" disabled={busy} onClick={openWalletPicker}>Change wallet</button><button className="quiet" disabled={busy} onClick={() => void run(disconnect)}>Disconnect wallet</button><p className="field-help">Disconnecting does not revoke trading permission. Revoke through Phoenix setup.</p></div></details>}
    {error && <p className="error wallet-error" role="alert">{error}</p>}
  </div>;
}
