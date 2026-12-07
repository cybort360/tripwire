import { PhoenixAccountMissingError } from "./phoenix-errors";

export interface DelegationStatusDeps {
  bot: () => Promise<string>;
  check: (wallet: string) => Promise<boolean>;
  subaccountIndex: number;
}
export async function delegationStatus(wallet: string, d: DelegationStatusDeps) {
  try {
    const bot = await d.bot();
    try {
      const delegated = await d.check(wallet);
      return { status: 200, body: { bot, delegated, hasPhoenixAccount: true, subaccountIndex: d.subaccountIndex } };
    } catch (e) {
      if (e instanceof PhoenixAccountMissingError) return { status: 200, body: { bot, delegated: false, hasPhoenixAccount: false, subaccountIndex: d.subaccountIndex } };
      return { status: 502, body: { error: "Phoenix account check unavailable. Retry to verify your existing account.", delegated: false, hasPhoenixAccount: null, subaccountIndex: d.subaccountIndex } };
    }
  } catch {
    return { status: 503, body: { error: "Trading service unavailable. Please retry later.", delegated: false, hasPhoenixAccount: null, subaccountIndex: d.subaccountIndex } };
  }
}
