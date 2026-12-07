"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "@/lib/client/wallet";
import { walletIssue } from "@/lib/client/wallet-support";
import { Icon } from "./Icon";

const catalog = [
  { name: "Phantom", url: "https://phantom.com" },
  { name: "Solflare", url: "https://solflare.com" },
  { name: "Backpack", url: "https://backpack.app" },
  { name: "MetaMask", url: "https://metamask.io" },
];
export function WalletPicker() {
  const { wallets, pickerOpen, closeWalletPicker, connect } = useWallet();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (pickerOpen && !element.open) element.showModal();
    if (!pickerOpen && element.open) element.close();
  }, [pickerOpen]);
  async function choose(wallet: typeof wallets[number]) {
    setBusy(wallet.name); setError(null);
    try { await connect(wallet); } catch (e) { setError(e instanceof Error ? e.message : "Wallet connection failed. Retry."); } finally { setBusy(null); }
  }
  const undetected = catalog.filter(c => !wallets.some(w => w.name.toLowerCase().includes(c.name.toLowerCase())));
  return <dialog className="wallet-dialog" ref={dialog} aria-labelledby="wallet-picker-title" onClose={closeWalletPicker} onCancel={closeWalletPicker} onClick={e => { if (e.target === dialog.current) closeWalletPicker(); }}>
    <div className="wallet-dialog-heading"><div><h2 id="wallet-picker-title">Connect your wallet</h2><p>Choose your Solana wallet to get started.</p></div><button className="quiet" onClick={closeWalletPicker} aria-label="Close wallet chooser"><Icon name="close" /></button></div>
    {wallets.length > 0 && <div className="wallet-options"><h3>Detected wallets</h3>{wallets.map(w => { const issue = walletIssue(w); return <button key={w.name} className="wallet-option" disabled={!!busy || !!issue} onClick={() => void choose(w)}><Image src={w.icon} width={34} height={34} alt="" unoptimized /><span>{w.name}<small>{issue ?? (busy === w.name ? "Approve the connection in your wallet" : "Ready to connect")}</small></span><span className="wallet-detected">{busy === w.name ? "Connecting…" : issue ? "Unavailable" : "Detected"}</span></button>; })}</div>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {undetected.length > 0 && <div className="wallet-options"><h3>{wallets.length ? "More Solana wallets" : "Get a Solana wallet"}</h3>{undetected.map(w => <a key={w.name} className="wallet-option wallet-install" href={w.url} target="_blank" rel="noreferrer"><span className="wallet-option-symbol"><Icon name="wallet" /></span><span>{w.name}<small>Install or open your wallet browser</small></span><span className="wallet-detected">Get wallet <Icon name="external" /></span></a>)}</div>}
    <p className="wallet-picker-note">On mobile, open this website inside your wallet’s browser. Compatible Solana wallets appear here automatically. Hardware-only accounts without message signing are unavailable.</p>
    <div className="wallet-picker-footer"><Icon name="shield" />Connecting does not grant trading permission.</div>
  </dialog>;
}
