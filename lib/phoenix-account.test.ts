import { beforeEach, describe, expect, it, vi } from "vitest";
import bs58 from "bs58";
const mocks = vi.hoisted(() => ({ read: vi.fn(), decode: vi.fn(), signer: vi.fn() }));
vi.mock("@ellipsis-labs/rise", () => ({ createPhoenixClient: () => ({ pda: { getTraderAddress: async () => "11111111111111111111111111111111" } }), getTraderDecoder: () => ({ decode: mocks.decode }), OrderFlags: {}, Side: {} }));
vi.mock("@solana/kit", async importOriginal => ({ ...await importOriginal<typeof import("@solana/kit")>(), createSolanaRpc: () => ({ getAccountInfo: () => ({ send: mocks.read }) }), createKeyPairSignerFromBytes: mocks.signer }));
import { createPhoenix } from "./phoenix";
import { PhoenixAccountMissingError } from "./phoenix-errors";
const make = () => createPhoenix({ rpcUrl: "https://rpc.example", botSecretKey: bs58.encode(new Uint8Array(64)), subaccountIndex: 1 });
beforeEach(() => { vi.clearAllMocks(); mocks.signer.mockResolvedValue({ address: "bot" }); });
describe("Phoenix delegation account read", () => {
  it("recognizes an RPC null account without trying to decode", async () => {
    mocks.read.mockResolvedValue({ value: null });
    await expect(make().isDelegatedToBot("11111111111111111111111111111111")).rejects.toBeInstanceOf(PhoenixAccountMissingError);
    expect(mocks.decode).not.toHaveBeenCalled();
  });
  it("preserves RPC outages as errors", async () => {
    mocks.read.mockRejectedValue(new Error("RPC offline"));
    await expect(make().isDelegatedToBot("11111111111111111111111111111111")).rejects.toThrow("RPC offline");
  });
  it("decodes existing account bytes and verifies the on-chain authority", async () => {
    mocks.read.mockResolvedValue({ value: { data: ["AQID", "base64"] } });
    mocks.decode.mockReturnValue({ positionAuthority: "bot" });
    expect(await make().isDelegatedToBot("11111111111111111111111111111111")).toBe(true);
    expect(mocks.decode).toHaveBeenCalledWith(Buffer.from([1, 2, 3]));
    mocks.decode.mockReturnValue({ positionAuthority: "owner" });
    expect(await make().isDelegatedToBot("11111111111111111111111111111111")).toBe(false);
  });
});
