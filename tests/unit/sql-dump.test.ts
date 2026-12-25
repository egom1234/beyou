import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { makeRestorable, splitStatements } from "../../scripts/sql-dump";

const dump = `PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE a (id TEXT PRIMARY KEY, b_id TEXT NOT NULL REFERENCES b(id), note TEXT);
INSERT INTO "a" ("id","b_id","note") VALUES('1','x','Ana''s; CREATE TABLE
END; "ñ"');
CREATE TABLE b (id TEXT PRIMARY KEY);
INSERT INTO "b" ("id") VALUES('x');
CREATE TRIGGER no_a BEFORE INSERT ON a
WHEN NEW.id = '1'
BEGIN
  SELECT RAISE(ABORT, 'NO; END');
END;
`;

it("turns a dump that fails into one that restores everything", () => {
  const restore = (sql: string) => { const db = new DatabaseSync(":memory:"); db.exec(`BEGIN; ${sql} COMMIT;`); return db; };
  expect(() => restore(dump)).toThrow();
  const db = restore(makeRestorable(dump));
  expect(db.prepare("SELECT note FROM a").get()).toEqual({ note: `Ana's; CREATE TABLE\nEND; "ñ"` });
  expect(() => db.exec("INSERT INTO a VALUES ('1','x','')")).toThrow("NO; END");
});
it("notices a truncated file", () => {
  expect(() => splitStatements(dump.slice(0, 200))).toThrow("incompleta");
});
