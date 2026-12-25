import "server-only";

export type EmailMessage = {
  /** The same for every attempt, so a retry never delivers twice. */
  id: string;
  to: string; subject: string; text: string; html: string; replyTo?: string;
  attachments?: { filename: string; content: string }[];
};
/** Implement this to change provider. Throw to have the email retried later. */
export interface EmailSender {
  /** What became of the email once accepted. */
  readonly outcome: "sent" | "stored";
  send(message: EmailMessage): Promise<void>;
}

export class ResendSender implements EmailSender {
  readonly outcome = "sent";
  constructor(private readonly apiKey: string, private readonly from: string) {}

  async send(message: EmailMessage): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json", "idempotency-key": message.id },
      body: JSON.stringify({
        from: this.from, to: [message.to], subject: message.subject, text: message.text, html: message.html,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.attachments ? { attachments: message.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64") })) } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return;
    const { name = "" } = (await response.json().catch(() => ({}))) as { name?: string };
    // Resend already accepted this email; only details changed since the first attempt.
    if (response.status === 409 && name === "invalid_idempotent_request") return;
    throw new Error(`Resend ${response.status} ${name}`.trim());
  }
}

export const OUTBOX = "outbox/";
/** Without a provider, emails are kept in the bucket (on disk in development) and the panel can show them. */
export class OutboxSender implements EmailSender {
  readonly outcome = "stored";
  constructor(private readonly bucket: R2Bucket) {}
  async send(message: EmailMessage): Promise<void> {
    await this.bucket.put(`${OUTBOX}${message.id}.json`, JSON.stringify(message));
  }
}

/** Stored emails hold personal details, so they go when their record does. */
export async function deleteStored(bucket: R2Bucket, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 1000) await bucket.delete(ids.slice(i, i + 1000).map((id) => `${OUTBOX}${id}.json`));
}

type EmailEnv = Pick<CloudflareEnv, "RESEND_API_KEY" | "EMAIL_FROM" | "IMAGES_BUCKET">;
export const emailConfigured = (env: Pick<EmailEnv, "RESEND_API_KEY" | "EMAIL_FROM">): boolean => Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
export function createSender(env: EmailEnv): EmailSender {
  return env.RESEND_API_KEY && env.EMAIL_FROM ? new ResendSender(env.RESEND_API_KEY, env.EMAIL_FROM) : new OutboxSender(env.IMAGES_BUCKET);
}
