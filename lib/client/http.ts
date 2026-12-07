/** Keep HTTP failures readable even when a proxy or server returns an empty body. */
export async function readApiJson<T>(response: Response, fallback: string): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string" && body.error.trim() ? body.error : fallback;
    throw new Error(message);
  }
  if (body === null) throw new Error(fallback);
  return body as T;
}
