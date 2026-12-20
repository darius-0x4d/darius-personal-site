import "server-only";
import { Kysely, PostgresDialect, type Generated } from "kysely";
import { Pool } from "pg";

export interface GuestbookTable {
  id: Generated<string>;
  user_id: string;
  name: string;
  body: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  edits_day: Generated<Date>;
  edits_today: Generated<number>;
  deleted_at: Date | null;
  removed_at: Date | null;
}

export interface AgentVisitsTable {
  day: string;
  agent_id: string;
  status: "verified" | "unverified" | "spoofed";
  count: number;
}

export interface AgentUnknownTable {
  name: string;
  first_seen: Generated<Date>;
  last_seen: Generated<Date>;
  hits: Generated<number>;
}

interface Database {
  guestbook: GuestbookTable;
  agent_visits: AgentVisitsTable;
  agent_visit_dedupe: { key: string; created_at: Generated<Date> };
  agent_unknown: AgentUnknownTable;
}

// Neon's Vercel integration sets POSTGRES_URL and DATABASE_URL to the
// pooled connection string.
// Anything else (like a leftover PlanetScale mysql:// URL) is ignored.
const connectionString = [process.env.POSTGRES_URL, process.env.DATABASE_URL].find((u) =>
  /^postgres(ql)?:\/\//.test(u ?? "")
);

let db: Kysely<Database> | null = null;

/** Whether a Postgres database is configured. Opens no connection. */
export function hasDatabase(): boolean {
  return Boolean(connectionString);
}

/** The database, or null when none is configured (local builds, previews without one). */
export function getDb(): Kysely<Database> | null {
  if (!connectionString) return null;
  if (!db) {
    db = new Kysely<Database>({
      dialect: new PostgresDialect({
        // Small pool shared by concurrent requests on one instance; idle
        // connections close quickly so a suspended instance holds none.
        pool: new Pool({ connectionString, max: 3, idleTimeoutMillis: 5_000 }),
      }),
    });
  }
  return db;
}
