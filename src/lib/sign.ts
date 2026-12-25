/** HMAC-SHA256 as base64url (43 characters). The purpose keeps uses apart. */
export async function sign(secret: string, purpose: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", key, encoder.encode(purpose))).toString("base64url");
}
