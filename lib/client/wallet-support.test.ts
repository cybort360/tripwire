import { describe, expect, it, vi } from "vitest";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { broadcastSignedTransaction, compatibleAccounts, sortWallets, transactionMethod, walletIssue } from "./wallet-support";

function wallet(name = "Phantom", method = "solana:signAndSendTransaction", versions: (0 | "legacy")[] = [0]): Wallet {
  return { version: "1.0.0", name, icon: "data:image/png;base64,AA==", chains: ["solana:mainnet"], accounts: [], features: { "standard:connect": { version: "1.0.0", connect: vi.fn() }, "solana:signMessage": { version: "1.0.0", signMessage: vi.fn() }, [method]: { version: "1.0.0", supportedTransactionVersions: versions, signAndSendTransaction: vi.fn(), signTransaction: vi.fn() } } } as unknown as Wallet;
}
function account(address = "mainnet", method = "solana:signAndSendTransaction"): WalletAccount {
  return { address, publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: ["solana:signMessage", method] } as WalletAccount;
}
describe("Solana wallet compatibility", () => {
  it.each(["Phantom", "Solflare", "Backpack", "MetaMask", "Another compatible wallet"])("accepts compatible %s without a name allowlist", name => {
    expect(walletIssue(wallet(name))).toBeNull();
  });
  it("accepts a sign-transaction wallet without a combined send method", () => {
    const w = wallet("Signer", "solana:signTransaction");
    expect(walletIssue(w)).toBeNull();
    expect(transactionMethod(w, account("mainnet", "solana:signTransaction"))).toBe("sign");
  });
  it("rejects legacy-only transactions and missing message signing", () => {
    expect(walletIssue(wallet("Legacy", "solana:signAndSendTransaction", ["legacy"]))).toMatch(/Versioned/);
    const w = wallet();
    const { "solana:signMessage": removed, ...features } = w.features;
    expect(removed).toBeDefined();
    expect(walletIssue({ ...w, features })).toMatch(/Message signing/);
  });
  it("filters accounts by chain and their own signing capabilities", () => {
    const supported = account();
    const wrongChain = { ...account("devnet"), chains: ["solana:devnet"] } as WalletAccount;
    const missingSigning = { ...account("readonly"), features: [] } as WalletAccount;
    expect(compatibleAccounts(wallet(), [wrongChain, missingSigning, supported])).toEqual([supported]);
  });
  it("does not use a wallet feature missing from the selected account", () => {
    expect(transactionMethod(wallet(), account("sign-only", "solana:signTransaction"))).toBeNull();
  });
  it("orders familiar choices without hiding other wallets or mutating input", () => {
    const input = [wallet("Other"), wallet("Backpack"), wallet("Solflare"), wallet("Phantom")];
    expect(sortWallets(input).map(w => w.name)).toEqual(["Phantom", "Solflare", "Backpack", "Other"]);
    expect(input[0].name).toBe("Other");
  });
});
describe("signed transaction broadcast fallback", () => {
  it("submits signed bytes with preflight enabled", async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ result: "transaction-signature" }));
    expect(await broadcastSignedTransaction(new Uint8Array([1, 2, 3]), "https://rpc.example", f)).toBe("transaction-signature");
    const request = JSON.parse(f.mock.calls[0][1]!.body as string);
    expect(request.params).toEqual(["AQID", { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed" }]);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("reports RPC failure without retrying the submission", async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ error: { message: "Simulation failed" } }));
    await expect(broadcastSignedTransaction(new Uint8Array([1]), "https://rpc.example", f)).rejects.toThrow("Simulation failed");
    expect(f).toHaveBeenCalledTimes(1);
  });
});
