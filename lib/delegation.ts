import { createPhoenixClient } from "@ellipsis-labs/rise";
import {
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import bs58 from "bs58";

export async function botAddress(botSecretKey: string): Promise<string> {
  return String((await createKeyPairSignerFromBytes(bs58.decode(botSecretKey))).address);
}

/**
 * Unsigned transaction (base64) that the user signs in Solflare.
 * delegate: the bot becomes position authority (can trade, cannot withdraw).
 * revoke:   position authority goes back to the user's own wallet.
 */
export async function buildDelegationTx(opts: {
  rpcUrl: string;
  wallet: string;
  newPositionAuthority: string;
  subaccountIndex: number;
}): Promise<string> {
  const client = createPhoenixClient({ rpcUrl: opts.rpcUrl, ws: false, exchangeMetadata: { stream: false } });
  const rpc = createSolanaRpc(opts.rpcUrl);
  const ix = await client.ixs.buildDelegateTrader({
    traderWallet: address(opts.wallet) as never,
    traderPdaIndex: 0,
    traderSubaccountIndex: opts.subaccountIndex,
    newPositionAuthority: address(opts.newPositionAuthority),
  });
  const { value: blockhash } = await rpc.getLatestBlockhash().send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(opts.wallet), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstruction(ix as never, m),
  );
  return getBase64EncodedWireTransaction(compileTransaction(message));
}
