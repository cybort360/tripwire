export class PhoenixAccountMissingError extends Error {
  constructor(public readonly subaccountIndex: number) {
    super(`No Phoenix account at subaccount ${subaccountIndex}`);
    this.name = "PhoenixAccountMissingError";
  }
}
