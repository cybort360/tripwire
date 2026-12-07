import type { Wallet, WalletAccount } from "@wallet-standard/base";
import type { StandardConnectFeature, StandardDisconnectFeature, StandardEventsFeature } from "@wallet-standard/features";
import type { SolanaSignAndSendTransactionFeature, SolanaSignMessageFeature, SolanaSignTransactionFeature } from "@solana/wallet-standard-features";

export const SOLANA_MAINNET = "solana:mainnet";
export type WalletFeatures = Partial<StandardConnectFeature & StandardDisconnectFeature & StandardEventsFeature & SolanaSignAndSendTransactionFeature & SolanaSignMessageFeature & SolanaSignTransactionFeature>;
export const walletFeatures = (wallet: Wallet) => wallet.features as WalletFeatures;

function supportsVersion(feature: { supportedTransactionVersions: readonly (string | number)[] } | undefined) {
  return !!feature?.supportedTransactionVersions.includes(0);
}
export function walletIssue(wallet: Wallet): string | null {
  const f = walletFeatures(wallet);
  if (!wallet.chains.includes(SOLANA_MAINNET)) return "Solana mainnet support required";
  if (!f["standard:connect"]) return "Wallet connection unavailable";
  if (!f["solana:signMessage"]) return "Message signing required for sign-in";
  if (!supportsVersion(f["solana:signAndSendTransaction"]) && !supportsVersion(f["solana:signTransaction"])) return "Versioned Solana transactions required";
  return null;
}
export function transactionMethod(wallet: Wallet, account: WalletAccount): "send" | "sign" | null {
  const f = walletFeatures(wallet);
  if (account.features.includes("solana:signAndSendTransaction") && supportsVersion(f["solana:signAndSendTransaction"])) return "send";
  if (account.features.includes("solana:signTransaction") && supportsVersion(f["solana:signTransaction"])) return "sign";
  return null;
}
export function compatibleAccounts(wallet: Wallet, accounts: readonly WalletAccount[]): WalletAccount[] {
  return accounts.filter(a => a.chains.includes(SOLANA_MAINNET) && a.features.includes("solana:signMessage") && transactionMethod(wallet, a) !== null);
}
export function sortWallets(wallets: readonly Wallet[]): Wallet[] {
  const rank = (w: Wallet) => ["phantom", "solflare", "backpack", "metamask"].findIndex(n => w.name.toLowerCase().includes(n));
  return [...wallets].sort((a, b) => (rank(a) < 0 ? 99 : rank(a)) - (rank(b) < 0 ? 99 : rank(b)) || a.name.localeCompare(b.name));
}
export async function broadcastSignedTransaction(signed: Uint8Array, rpcUrl: string, f: typeof fetch = fetch): Promise<string> {
  let binary = "";
  for (const byte of signed) binary += String.fromCharCode(byte);
  const res = await f(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: [btoa(binary), { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed" }] }) });
  const body = await res.json();
  if (!res.ok || body.error || typeof body.result !== "string") throw new Error(body.error?.message ?? "Transaction submission failed. Check your wallet and retry.");
  return body.result;
}
