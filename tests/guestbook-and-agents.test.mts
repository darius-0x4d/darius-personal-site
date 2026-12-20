// Run: TEST_DATABASE_URL=postgres://... node --test tests/
// Needs an empty Postgres database; the migration is applied first.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { checkMessage, displayName } from "../lib/guestbook-message.ts";
import { deleteOwnEntry, getOwnEntry, listEntries, removeEntry, saveEntry, MAX_EDITS_PER_DAY } from "../lib/guestbook-store.ts";
import { agentReview, agentSummary, blockListFrom, classifyUserAgent, collectCidrs, recordVisit, KNOWN_AGENTS } from "../lib/agents.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to an empty test database");
const db = new Kysely<any>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 2 }) }) });

before(async () => {
  await sql`DROP TABLE IF EXISTS guestbook, agent_visits, agent_visit_dedupe, agent_unknown, schema_migrations CASCADE`.execute(db);
  const { execFileSync } = await import("node:child_process");
  execFileSync("node", ["scripts/db-migrate.mjs"], { env: { ...process.env, POSTGRES_URL: url }, stdio: "pipe" });
});
after(() => db.destroy());

// Lets a test pretend the last edit happened long ago.
const age = (userId: string) => sql`UPDATE guestbook SET updated_at = now() - interval '1 hour' WHERE user_id = ${userId}`.execute(db);

test("messages: hidden characters stripped, whitespace collapsed, length enforced", () => {
  assert.equal(checkMessage("  hi\u202Ethere\u200B  you  ").message, "hi there you");
  assert.equal(checkMessage("👨‍👩‍👧 family").message, "👨‍👩‍👧 family", "emoji joiners survive");
  assert.equal(checkMessage("<script>alert(1)</script>").message, "<script>alert(1)</script>", "stored as text; React escapes it");
  assert.equal(checkMessage("   ").ok, false);
  assert.equal(checkMessage(42).ok, false);
  assert.equal(checkMessage("x".repeat(280)).ok, true);
  assert.equal(checkMessage("x".repeat(281)).ok, false);
  assert.equal(displayName(undefined), "Anonymous");
  assert.equal([...displayName("n".repeat(100))].length, 60);
});

test("guestbook: one entry per account, edits replace it", async () => {
  assert.equal(await saveEntry(db, "github:1", "Ada", "first"), "saved");
  await age("github:1");
  assert.equal(await saveEntry(db, "github:1", "Ada", "second"), "saved");
  const mine = (await listEntries(db)).filter((e) => e.userId === "github:1");
  assert.equal(mine.length, 1);
  assert.equal(mine[0].body, "second");
});

test("guestbook: cooldown blocks rapid edits", async () => {
  assert.equal(await saveEntry(db, "github:2", "Bo", "hello"), "saved");
  assert.equal(await saveEntry(db, "github:2", "Bo", "spam"), "too-soon");
  assert.equal((await getOwnEntry(db, "github:2"))?.body, "hello");
});

test("guestbook: daily edit cap", async () => {
  await saveEntry(db, "google:3", "Cy", "v0");
  for (let i = 1; i < MAX_EDITS_PER_DAY; i++) {
    await age("google:3");
    assert.equal(await saveEntry(db, "google:3", "Cy", `v${i}`), "saved");
  }
  await age("google:3");
  assert.equal(await saveEntry(db, "google:3", "Cy", "one too many"), "daily-limit");
});

test("guestbook: delete then re-sign is still rate limited", async () => {
  await saveEntry(db, "github:4", "Di", "hi");
  await age("github:4");
  assert.equal(await deleteOwnEntry(db, "github:4"), true);
  assert.equal(await getOwnEntry(db, "github:4"), null);
  assert.equal(await saveEntry(db, "github:4", "Di", "back again"), "too-soon", "delete counts as an edit for the cooldown");
  await age("github:4");
  assert.equal(await saveEntry(db, "github:4", "Di", "back again"), "saved");
});

test("guestbook: owner removal hides the entry and blocks that account", async () => {
  await saveEntry(db, "github:5", "Eve", "bad words");
  const entry = await getOwnEntry(db, "github:5");
  assert.equal(await removeEntry(db, entry!.id), true);
  assert.ok(!(await listEntries(db)).some((e) => e.userId === "github:5"));
  await age("github:5");
  assert.equal(await saveEntry(db, "github:5", "Eve", "I'm back"), "removed");
  assert.equal(await removeEntry(db, "1; DROP TABLE guestbook"), false, "non-numeric ids rejected");
});

test("guestbook: SQL-looking input is stored as plain data", async () => {
  const text = "'); DROP TABLE guestbook; --";
  assert.equal(await saveEntry(db, "github:6", "Robert'); --", text), "saved");
  assert.equal((await getOwnEntry(db, "github:6"))?.body, text);
});

test("agents: classification", () => {
  const ua = (s: string) => classifyUserAgent(s);
  assert.equal((ua("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)") as any).agent.id, "claudebot");
  assert.equal((ua("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)") as any).agent.id, "googlebot");
  assert.equal((ua("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot") as any).agent.id, "gptbot");
  assert.deepEqual(ua("Mozilla/5.0 (compatible; FooBot/1.0; +https://foo.example)"), { kind: "unknown", name: "FooBot" });
  assert.equal(ua("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), null);
  assert.equal(ua("curl/8.5.0"), null);
  assert.equal(ua("python-requests/2.32"), null);
  assert.equal(ua(null), null);
  const evil = ua("<img src=x onerror=alert(1)>EvilBot") as any;
  assert.match(evil.name, /^[A-Za-z0-9._-]{2,48}$/, "only safe characters reach the database");
});

test("agents: CIDR parsing and matching", () => {
  const cidrs = collectCidrs({ prefixes: [{ ipv4Prefix: "192.0.2.0/24" }, { ipv6Prefix: "2001:db8::/32" }], other: ["198.51.100.0/25", "not a cidr"] });
  assert.deepEqual(cidrs.sort(), ["192.0.2.0/24", "198.51.100.0/25", "2001:db8::/32"]);
  const list = blockListFrom(cidrs);
  assert.equal(list.check("192.0.2.77", "ipv4"), true);
  assert.equal(list.check("203.0.113.1", "ipv4"), false);
  assert.equal(list.check("2001:db8::1", "ipv6"), true);
});

test("agents: counted once per agent per visitor per hour, verified vs spoofed", async () => {
  const claude = KNOWN_AGENTS.find((a) => a.id === "claudebot")!;
  const gpt = KNOWN_AGENTS.find((a) => a.id === "gptbot")!;
  // Same contract as verifyAgent: no documented check means "unverified".
  const fakeVerify = async (a: { verify?: unknown }, ip: string | null) =>
    (!a.verify ? "unverified" : ip === "192.0.2.1" ? "verified" : "spoofed") as "verified" | "unverified" | "spoofed";
  const now = new Date("2026-12-20T10:15:00Z");
  const secret = "test-secret";

  assert.equal(await recordVisit(db, { kind: "known", agent: claude }, "192.0.2.1", secret, fakeVerify, now), "counted");
  assert.equal(await recordVisit(db, { kind: "known", agent: claude }, "192.0.2.1", secret, fakeVerify, now), "duplicate");
  assert.equal(await recordVisit(db, { kind: "known", agent: claude }, "192.0.2.1", secret, fakeVerify, new Date("2026-12-20T11:01:00Z")), "counted", "next hour counts again");
  assert.equal(await recordVisit(db, { kind: "known", agent: claude }, "203.0.113.9", secret, fakeVerify, now), "counted", "impostor recorded as spoofed");
  assert.equal(await recordVisit(db, { kind: "known", agent: gpt }, "198.51.100.4", secret, fakeVerify, now), "counted");
  assert.equal(await recordVisit(db, { kind: "unknown", name: "FooBot" }, "198.51.100.5", secret, fakeVerify, now), "counted");

  // The summary reads "the last 7 days" from the database clock; move the rows to today.
  await sql`UPDATE agent_visits SET day = current_date`.execute(db);
  const { rows, other } = await agentSummary(db);
  assert.equal(rows.find((r) => r.id === "claudebot")?.count, 2, "only verified ClaudeBot visits are public");
  assert.equal(rows.find((r) => r.id === "gptbot")?.count, 1, "no documented check: counted as unverified");
  assert.equal(other, 1);
  const review = await agentReview(db);
  assert.deepEqual(review.unknown.map((u: any) => u.name), ["FooBot"]);
  assert.deepEqual(review.spoofed.map((s: any) => [s.agent_id, s.total]), [["claudebot", 1]]);

  const stored = await sql<{ key: string }>`SELECT key FROM agent_visit_dedupe`.execute(db);
  assert.ok(stored.rows.every((r) => !r.key.includes("192.0.2.1")), "raw IPs are never stored");
});
