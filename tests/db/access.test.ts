import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loginAttempts, services, users } from "@/db/schema";
import { seedStatements } from "@/db/seed-data";
import { checkCredentials } from "@/lib/auth/credentials";
import { hashPassword } from "@/lib/auth/password";
import { createTestDb } from "./helpers";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
const { loadActor } = await import("@/lib/auth/actor");

let t: Awaited<ReturnType<typeof createTestDb>>;
const good = { email: "Ana@Example.com", password: "una-clave-de-prueba" };

beforeAll(async () => {
  t = await createTestDb();
  await t.db.insert(users).values({
    id: "ana", email: "ana@example.com", name: "Ana", role: "reception", passwordHash: await hashPassword(good.password),
  });
});
afterAll(() => t.dispose());
beforeEach(async () => {
  await t.db.delete(loginAttempts);
  await t.db.update(users).set({ active: true, sessionVersion: 1 });
});

describe("login", () => {
  it("accepts the right password and rejects everything else", async () => {
    expect((await checkCredentials(t.db, good, "1.1.1.1"))?.id).toBe("ana");
    expect(await checkCredentials(t.db, { ...good, password: "otra" }, "1.1.1.1")).toBeNull();
    expect(await checkCredentials(t.db, { ...good, email: "nadie@example.com" }, "1.1.1.1")).toBeNull();
    expect(await checkCredentials(t.db, { email: "x" }, "1.1.1.1")).toBeNull();
  });
  it("blocks after five failures, only from that address, and recovers after 15 minutes", async () => {
    const now = new Date("2027-01-10T10:00:00Z");
    for (let i = 0; i < 5; i++) await checkCredentials(t.db, { ...good, password: "mal" }, "1.1.1.1", now);
    expect(await checkCredentials(t.db, good, "1.1.1.1", now)).toBeNull();
    expect(await checkCredentials(t.db, good, "2.2.2.2", now)).not.toBeNull();
    expect(await checkCredentials(t.db, good, "1.1.1.1", new Date(now.getTime() + 16 * 60_000))).not.toBeNull();
  });
  it("rejects inactive users", async () => {
    await t.db.update(users).set({ active: false });
    expect(await checkCredentials(t.db, good, "1.1.1.1")).toBeNull();
  });
});

describe("session", () => {
  it("ends when the user is disabled or signed out everywhere", async () => {
    expect((await loadActor(t.db, "ana", 1))?.role).toBe("reception");
    await t.db.update(users).set({ sessionVersion: 2 });
    expect(await loadActor(t.db, "ana", 1)).toBeNull();
    await t.db.update(users).set({ active: false });
    expect(await loadActor(t.db, "ana", 2)).toBeNull();
  });
});

it("keeps panel edits when the seed runs again", async () => {
  await t.db.update(services).set({ priceCents: 9900 }).where(eq(services.id, "corte-mujer"));
  await t.d1.batch(seedStatements().map((s) => t.d1.prepare(s)));
  const all = await t.db.select().from(services);
  expect(all).toHaveLength(12);
  expect(all.find((s) => s.id === "corte-mujer")?.priceCents).toBe(9900);
});
