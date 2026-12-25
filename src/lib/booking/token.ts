import { sign } from "@/lib/sign";

/**
 * The secret in a customer's link. It is derived from the appointment, so later
 * emails can include it although the database only stores its hash.
 */
export function appointmentToken(secret: string, appointmentId: string): Promise<string> {
  return sign(secret, `appointment:${appointmentId}`);
}

export async function hashToken(token: string): Promise<string> {
  return Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))).toString("hex");
}
