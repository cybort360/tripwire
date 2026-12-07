"use client";

import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import bs58 from "bs58";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { authMessage } from "../auth";
import { readApiJson } from "./http";
import { broadcastSignedTransaction, compatibleAccounts, SOLANA_MAINNET, sortWallets, transactionMethod, walletFeatures, walletIssue } from "./wallet-support";

interface WalletCtx {
  wallets: Wallet[];
  accounts: WalletAccount[];
  address: string | null;
  walletName: string | null;
  pickerOpen: boolean;
  sessionVersion: number;
  openWalletPicker(): void;
  closeWalletPicker(): void;
  connect(w: Wallet): Promise<void>;
  selectAccount(address: string): Promise<void>;
  disconnect(): Promise<void>;
  signIn(): Promise<void>;
  signAndSend(base64Tx: string): Promise<string>;
}
const Ctx = createContext<WalletCtx | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [accounts, setAccounts] = useState<WalletAccount[]>([]);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const current = useRef<{ wallet: Wallet | null; account: WalletAccount | null }>({ wallet: null, account: null });
  const connecting = useRef(false);
  const openWalletPicker = useCallback(() => setPickerOpen(true), []);
  const closeWalletPicker = useCallback(() => setPickerOpen(false), []);
  const clearSession = useCallback(async () => {
    setSessionVersion(n => n + 1);
    const res = await fetch("/api/session", { method: "DELETE" });
    if (!res.ok) throw new Error("Session could not be cleared. Retry before signing in again.");
  }, []);
  useEffect(() => {
    const api = getWallets();
    const refresh = () => setWallets(sortWallets(api.get().filter(w => w.chains.some(c => c.startsWith("solana:")))));
    refresh();
    const offs = [api.on("register", refresh), api.on("unregister", refresh)];
    return () => offs.forEach(off => off());
  }, []);
  useEffect(() => {
    if (!wallet) return;
    return walletFeatures(wallet)["standard:events"]?.on("change", properties => {
      if (!properties.accounts && !properties.chains && !properties.features) return;
      const nextAccounts = walletIssue(wallet) ? [] : compatibleAccounts(wallet, properties.accounts ?? wallet.accounts);
      const previous = current.current.account;
      const next = nextAccounts.find(a => a.address === previous?.address) ?? nextAccounts[0] ?? null;
      current.current = { wallet: next ? wallet : null, account: next };
      setAccounts(nextAccounts); setAccount(next);
      if (!next) setWallet(null);
      if (previous?.address !== next?.address) void clearSession().catch(() => {});
    });
  }, [wallet, clearSession]);
  const connect = useCallback(async (nextWallet: Wallet) => {
    if (connecting.current) return;
    const issue = walletIssue(nextWallet);
    if (issue) throw new Error(issue);
    connecting.current = true;
    try {
      const result = await walletFeatures(nextWallet)["standard:connect"]!.connect();
      const nextAccounts = compatibleAccounts(nextWallet, result.accounts);
      if (!nextAccounts[0]) throw new Error("Choose a Solana mainnet account with message and transaction signing enabled.");
      await clearSession();
      current.current = { wallet: nextWallet, account: nextAccounts[0] };
      setWallet(nextWallet); setAccounts(nextAccounts); setAccount(nextAccounts[0]); setPickerOpen(false);
    } finally { connecting.current = false; }
  }, [clearSession]);
  const selectAccount = useCallback(async (nextAddress: string) => {
    const next = accounts.find(a => a.address === nextAddress);
    if (!next || !wallet) throw new Error("Account unavailable. Reconnect your wallet.");
    await clearSession();
    current.current = { wallet, account: next }; setAccount(next);
  }, [accounts, wallet, clearSession]);
  const disconnect = useCallback(async () => {
    const previous = current.current.wallet;
    try {
      await clearSession();
      await (previous && walletFeatures(previous)["standard:disconnect"]?.disconnect());
    } finally {
      current.current = { wallet: null, account: null };
      setWallet(null); setAccounts([]); setAccount(null);
    }
  }, [clearSession]);
  const signIn = useCallback(async () => {
    const { wallet: w, account: a } = current.current;
    if (!w || !a) throw new Error("Connect a wallet first");
    const message = authMessage(a.address, new Date());
    const [out] = await walletFeatures(w)["solana:signMessage"]!.signMessage({ account: a, message: new TextEncoder().encode(message) });
    if (!out?.signature) throw new Error("The wallet returned no signature. Retry sign-in.");
    if (current.current.wallet !== w || current.current.account?.address !== a.address) throw new Error("Wallet changed. Sign in with your current account.");
    const res = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: a.address, message, signature: bs58.encode(out.signature) }) });
    if (current.current.wallet !== w || current.current.account?.address !== a.address) { await clearSession(); throw new Error("Wallet changed. Sign in again."); }
    const result = await readApiJson<{ wallet?: string }>(res, "Sign-in service is unavailable. Please retry.");
    if (result.wallet !== a.address) { await clearSession(); throw new Error("Sign-in did not match your wallet. Please sign in again."); }
  }, [clearSession]);
  const signAndSend = useCallback(async (base64Tx: string) => {
    const { wallet: w, account: a } = current.current;
    if (!w || !a) throw new Error("Connect a wallet first");
    const transaction = Uint8Array.from(atob(base64Tx), c => c.charCodeAt(0));
    const method = transactionMethod(w, a);
    if (method === "send") {
      const [out] = await walletFeatures(w)["solana:signAndSendTransaction"]!.signAndSendTransaction({ account: a, chain: SOLANA_MAINNET, transaction, options: { commitment: "confirmed" } });
      if (!out?.signature) throw new Error("No transaction signature returned. Check your wallet before retrying.");
      return bs58.encode(out.signature);
    }
    if (method === "sign") {
      const [out] = await walletFeatures(w)["solana:signTransaction"]!.signTransaction({ account: a, chain: SOLANA_MAINNET, transaction });
      if (!out?.signedTransaction) throw new Error("The wallet returned no signed transaction.");
      if (current.current.wallet !== w || current.current.account?.address !== a.address) throw new Error("Wallet changed before submission. Recheck your account and retry.");
      return broadcastSignedTransaction(out.signedTransaction, process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com");
    }
    throw new Error("This account does not support the required Solana transactions.");
  }, []);
  const value = useMemo<WalletCtx>(() => ({ wallets, accounts, address: account?.address ?? null, walletName: wallet?.name ?? null, pickerOpen, sessionVersion, openWalletPicker, closeWalletPicker, connect, selectAccount, disconnect, signIn, signAndSend }), [wallets, accounts, account, wallet, pickerOpen, sessionVersion, openWalletPicker, closeWalletPicker, connect, selectAccount, disconnect, signIn, signAndSend]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useWallet(): WalletCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet must be used inside WalletProvider");
  return v;
}
