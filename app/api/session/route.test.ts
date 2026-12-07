import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ deps: vi.fn(), wallet: vi.fn(), login: vi.fn() }));
vi.mock("@/lib/server", () => ({ apiDeps: mocks.deps, sessionWallet: mocks.wallet, json: (status: number, body: unknown) => Response.json(body, { status }) }));
vi.mock("@/lib/api", () => ({ loginHandler: mocks.login }));
import { DELETE, GET, POST } from "./route";
const request = (url = "http://127.0.0.1:3000/api/session") => new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: "test-wallet", message: "signed-message", signature: "signature" }) });
beforeEach(() => { vi.resetAllMocks(); mocks.deps.mockResolvedValue({}); mocks.login.mockResolvedValue({ status: 200, body: { wallet: "test-wallet" }, token: "session-token" }); });
afterEach(() => vi.unstubAllEnvs());
describe("session route reliability", () => {
  it("returns JSON when session configuration is missing", async () => {
    mocks.deps.mockRejectedValue(new Error("SESSION_SECRET is not set"));
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Sign-in service is unavailable. Please retry in a moment." });
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  it("returns JSON when the database fails", async () => {
    mocks.login.mockRejectedValue(new Error("Database unavailable"));
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("application/json");
  });
  it("rejects malformed and null request bodies", async () => {
    for (const body of ["{", "null", "[]"]) {
      const res = await POST(new Request("http://127.0.0.1:3000/api/session", { method: "POST", body }));
      expect(res.status).toBe(400);
    }
    expect(mocks.login).not.toHaveBeenCalled();
  });
  it("sets a locally usable HTTP-only cookie in local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = await POST(request());
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Max-Age=86400");
    expect(cookie).not.toContain("Secure");
  });
  it("keeps Secure cookies in production, HTTPS, and non-local development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await POST(request())).headers.get("set-cookie")).toContain("Secure");
    vi.stubEnv("NODE_ENV", "development");
    expect((await POST(request("https://localhost/api/session"))).headers.get("set-cookie")).toContain("Secure");
    expect((await POST(request("http://example.com/api/session"))).headers.get("set-cookie")).toContain("Secure");
  });
  it("does not set a cookie when wallet authentication fails", async () => {
    mocks.login.mockResolvedValue({ status: 401, body: { error: "Invalid signature" } });
    const res = await POST(request());
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
  it("returns structured session read errors and clears cookies on logout", async () => {
    mocks.wallet.mockImplementation(() => { throw new Error("Configuration unavailable"); });
    expect((await GET(new Request("http://127.0.0.1:3000/api/session"))).status).toBe(503);
    expect((await DELETE(new Request("http://127.0.0.1:3000/api/session"))).headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
