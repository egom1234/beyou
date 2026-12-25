import "server-only";

/** Without a secret (local development) the check is skipped. */
export async function passesTurnstile(secret: string | undefined, response: string, ip: string): Promise<boolean> {
  if (!secret) return true;
  if (!response) return false;
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", response);
  body.set("remoteip", ip);
  const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  return ((await result.json()) as { success: boolean }).success;
}
