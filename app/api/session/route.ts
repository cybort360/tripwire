import { loginHandler } from "@/lib/api";
import { SESSION_COOKIE } from "@/lib/session";
import { apiDeps, json, sessionWallet } from "@/lib/server";

function cookie(req: Request, value: string, maxAge: number) {
  const url = new URL(req.url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const secure = process.env.NODE_ENV === "production" || url.protocol === "https:" || !local;
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Strict; Max-Age=${maxAge}`;
}
const unavailable = () => json(503, { error: "Sign-in service is unavailable. Please retry in a moment." });

export async function GET(req: Request) {
  try {
    const wallet = sessionWallet(req);
    return wallet ? json(200, { wallet }) : json(401, { error: "Sign in with your wallet to continue." });
  } catch { return unavailable(); }
}

export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "Invalid sign-in request. Please sign in again." });
  try {
    const res = await loginHandler(body, await apiDeps());
    const out = json(res.status, res.body);
    if (res.token) out.headers.set("set-cookie", cookie(req, res.token, 24 * 3600));
    return out;
  } catch { return unavailable(); }
}

export async function DELETE(req: Request) {
  const out = json(200, { ok: true });
  out.headers.set("set-cookie", cookie(req, "", 0));
  return out;
}
