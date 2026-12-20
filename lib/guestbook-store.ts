// Guestbook data access. Every rule that keeps the guestbook safe is
// enforced here, in SQL, not in the browser: one entry per account, an
// edit cooldown, a daily edit cap, and owner removal that sticks.
import { sql, type Kysely } from "kysely";

export const EDIT_COOLDOWN_SECONDS = 30;
export const MAX_EDITS_PER_DAY = 10;

export type Entry = { id: string; userId: string; name: string; body: string; createdAt: Date; updatedAt: Date };

// The store only needs the guestbook table; typed loosely so tests can pass
// a Kysely instance without importing the server-only db module.
type Db = Kysely<any>;

export async function listEntries(db: Db, limit = 100): Promise<Entry[]> {
  const rows = await db
    .selectFrom("guestbook")
    .select(["id", "user_id", "name", "body", "created_at", "updated_at"])
    .where("deleted_at", "is", null)
    .where("removed_at", "is", null)
    .orderBy("created_at", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) => ({
    id: String(r.id),
    userId: r.user_id,
    name: r.name,
    body: r.body,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export type SaveResult = "saved" | "too-soon" | "daily-limit" | "removed";

/**
 * Creates the account's entry or replaces its text. `message` and `name`
 * must already be cleaned with checkMessage/displayName.
 */
export async function saveEntry(db: Db, userId: string, name: string, message: string): Promise<SaveResult> {
  const saved = await sql<{ id: string }>`
    INSERT INTO guestbook (user_id, name, body)
    VALUES (${userId}, ${name}, ${message})
    ON CONFLICT (user_id) DO UPDATE SET
      name        = EXCLUDED.name,
      body        = EXCLUDED.body,
      updated_at  = now(),
      deleted_at  = NULL,
      created_at  = CASE WHEN guestbook.deleted_at IS NULL THEN guestbook.created_at ELSE now() END,
      edits_today = CASE WHEN guestbook.edits_day = current_date THEN guestbook.edits_today + 1 ELSE 1 END,
      edits_day   = current_date
    WHERE guestbook.removed_at IS NULL
      AND guestbook.updated_at < now() - make_interval(secs => ${EDIT_COOLDOWN_SECONDS})
      AND (guestbook.edits_day <> current_date OR guestbook.edits_today < ${MAX_EDITS_PER_DAY})
    RETURNING id
  `.execute(db);
  if (saved.rows.length) return "saved";

  // Nothing written: work out which rule stopped it.
  const row = await db
    .selectFrom("guestbook")
    .select(["removed_at", "edits_day", "edits_today"])
    .select(sql<string>`current_date::text`.as("today"))
    .select(sql<string>`edits_day::text`.as("edits_day_text"))
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (row?.removed_at) return "removed";
  if (row && row.edits_day_text === row.today && row.edits_today >= MAX_EDITS_PER_DAY) return "daily-limit";
  return "too-soon";
}

/** The account's own visible entry, for prefilling the form. */
export async function getOwnEntry(db: Db, userId: string): Promise<Entry | null> {
  const entries = await db
    .selectFrom("guestbook")
    .select(["id", "user_id", "name", "body", "created_at", "updated_at"])
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .where("removed_at", "is", null)
    .execute();
  const r = entries[0];
  return r
    ? { id: String(r.id), userId: r.user_id, name: r.name, body: r.body, createdAt: r.created_at, updatedAt: r.updated_at }
    : null;
}

/** The author deletes their own entry. They may sign again later. */
export async function deleteOwnEntry(db: Db, userId: string): Promise<boolean> {
  const res = await db
    .updateTable("guestbook")
    .set({ deleted_at: sql`now()`, updated_at: sql`now()` })
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return Number(res.numUpdatedRows) > 0;
}

/** The site owner removes an entry. That account cannot post again. */
export async function removeEntry(db: Db, id: string): Promise<boolean> {
  if (!/^\d{1,18}$/.test(id)) return false;
  const res = await db
    .updateTable("guestbook")
    .set({ removed_at: sql`now()` })
    .where("id", "=", id)
    .where("removed_at", "is", null)
    .executeTakeFirst();
  return Number(res.numUpdatedRows) > 0;
}
