const enc = new TextEncoder();
const toHex = (b: ArrayBuffer) =>
  Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");
export async function sign(secret: string, timestamp: string, body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(timestamp + "." + body)));
}
export async function verify(
  secret: string,
  timestamp: string,
  body: string,
  digest: string,
  now = Date.now(),
) {
  if (
    secret.length < 32 ||
    !/^\d{13}$/.test(timestamp) ||
    Math.abs(now - Number(timestamp)) > 5 * 60_000 ||
    !/^[a-f0-9]{64}$/.test(digest)
  )
    return false;
  const expected = await sign(secret, timestamp, body);
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++)
    mismatch |= expected.charCodeAt(i) ^ digest.charCodeAt(i);
  return mismatch === 0;
}
export async function signedHeaders(secret: string, body: string) {
  const ts = Date.now().toString();
  if (secret.length < 32) throw new Error("Signing secret not configured");
  return {
    "Content-Type": "application/json",
    "X-LendLoop-Timestamp": ts,
    "X-LendLoop-Signature": await sign(secret, ts, body),
  };
}
