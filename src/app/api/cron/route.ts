import { timingSafeEqual } from "node:crypto";
import { createDb, getEnv } from "@/db/client";
import { emailConfig } from "@/lib/email/deliver";
import { deliverEmails, forgetOldEmails, queueReminders } from "@/lib/email/queue";
import { createSender, deleteStored } from "@/lib/email/sender";
import { sign } from "@/lib/sign";

/** Called by the Cron Trigger in worker.ts. */
export async function POST(request: Request): Promise<Response> {
  const env = await getEnv();
  const expected = Buffer.from(`Bearer ${await sign(env.AUTH_SECRET, "cron")}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response("No autorizado", { status: 401 });
  const db = createDb(env.DB);
  const reminders = await queueReminders(db);
  await deliverEmails(db, createSender(env), emailConfig(env));
  await deleteStored(env.IMAGES_BUCKET, await forgetOldEmails(db));
  return Response.json({ reminders });
}
