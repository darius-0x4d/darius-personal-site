// Recognizes crawlers and AI agents from their user-agent, checks that the
// big ones really are who they claim, and keeps aggregate counters.
import { createHmac } from "node:crypto";
import { promises as dns } from "node:dns";
import { BlockList, isIP } from "node:net";
import { sql, type Kysely } from "kysely";

type Verification =
  | { kind: "rdns"; suffixes: string[] } // reverse DNS, then forward-confirm
  | { kind: "ip-list"; url: string }; // operator-published JSON of IP ranges

export type KnownAgent = {
  id: string;
  name: string;
  operator: string;
  pattern: RegExp;
  verify?: Verification;
};

// Verification is listed only where the operator documents it. Agents
// without it are counted and labelled "unverified" on the page.
const ANTHROPIC_IPS: Verification = { kind: "ip-list", url: "https://claude.com/crawling/bots.json" };

export const KNOWN_AGENTS: KnownAgent[] = [
  { id: "claude-searchbot", name: "Claude-SearchBot", operator: "Anthropic", pattern: /Claude-SearchBot/i, verify: ANTHROPIC_IPS },
  { id: "claude-user", name: "Claude-User", operator: "Anthropic", pattern: /Claude-User/i, verify: ANTHROPIC_IPS },
  { id: "claudebot", name: "ClaudeBot", operator: "Anthropic", pattern: /ClaudeBot/i, verify: ANTHROPIC_IPS },
  { id: "gptbot", name: "GPTBot", operator: "OpenAI", pattern: /GPTBot/i },
  { id: "oai-searchbot", name: "OAI-SearchBot", operator: "OpenAI", pattern: /OAI-SearchBot/i },
  { id: "chatgpt-user", name: "ChatGPT-User", operator: "OpenAI", pattern: /ChatGPT-User/i },
  { id: "perplexitybot", name: "PerplexityBot", operator: "Perplexity", pattern: /PerplexityBot/i },
  { id: "perplexity-user", name: "Perplexity-User", operator: "Perplexity", pattern: /Perplexity-User/i },
  { id: "googlebot", name: "Googlebot", operator: "Google", pattern: /Googlebot/i, verify: { kind: "rdns", suffixes: [".googlebot.com", ".google.com", ".googleusercontent.com"] } },
  { id: "bingbot", name: "Bingbot", operator: "Microsoft", pattern: /bingbot/i, verify: { kind: "rdns", suffixes: [".search.msn.com"] } },
  { id: "applebot", name: "Applebot", operator: "Apple", pattern: /Applebot/i, verify: { kind: "rdns", suffixes: [".applebot.apple.com"] } },
  { id: "duckduckbot", name: "DuckDuckBot", operator: "DuckDuckGo", pattern: /DuckDuckBot/i },
  { id: "amazonbot", name: "Amazonbot", operator: "Amazon", pattern: /Amazonbot/i },
  { id: "meta-externalagent", name: "Meta-ExternalAgent", operator: "Meta", pattern: /meta-externalagent/i },
  { id: "ccbot", name: "CCBot", operator: "Common Crawl", pattern: /CCBot/i },
];

export const OTHER_AGENT_ID = "other";

// Generic HTTP clients and scripts are not agents worth counting.
const GENERIC_CLIENTS = /\b(curl|wget|python-requests|python-urllib|aiohttp|httpx|go-http-client|node-fetch|undici|axios|okhttp|java|libwww-perl|postmanruntime|insomnia)\b/i;
// A self-declared bot names itself with one of these words.
const BOT_NAME = /([A-Za-z][A-Za-z0-9._-]{0,40}?(?:bot|crawler|spider|agent))\b/i;

export type Classification =
  | { kind: "known"; agent: KnownAgent }
  | { kind: "unknown"; name: string };

/** Which agent this user-agent claims to be, or null for browsers and scripts. */
export function classifyUserAgent(userAgent: string | null): Classification | null {
  if (!userAgent) return null;
  const ua = userAgent.slice(0, 512);
  const agent = KNOWN_AGENTS.find((a) => a.pattern.test(ua));
  if (agent) return { kind: "known", agent };
  if (GENERIC_CLIENTS.test(ua)) return null;
  const match = ua.match(BOT_NAME);
  if (!match) return null;
  // Only [A-Za-z0-9._-], 2–48 characters, reaches the database.
  const name = match[1].replace(/[^A-Za-z0-9._-]/g, "").slice(0, 48);
  return name.length >= 2 ? { kind: "unknown", name } : null;
}

// --- Verification -----------------------------------------------------

const VERIFY_TIMEOUT_MS = 2_000;
const IP_LIST_TTL_MS = 24 * 60 * 60 * 1000;
const RESULT_TTL_MS = 60 * 60 * 1000;

function withTimeout<T>(p: Promise<T>, ms = VERIFY_TIMEOUT_MS): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

const ipLists = new Map<string, { list: BlockList; expires: number }>();

/** Collects CIDR strings from any JSON shape (prefix objects or plain strings). */
export function collectCidrs(json: unknown, out: string[] = []): string[] {
  if (typeof json === "string") {
    if (/^[0-9a-f:.]+\/\d{1,3}$/i.test(json.trim())) out.push(json.trim());
  } else if (Array.isArray(json)) {
    for (const v of json) collectCidrs(v, out);
  } else if (json && typeof json === "object") {
    for (const v of Object.values(json)) collectCidrs(v, out);
  }
  return out;
}

export function blockListFrom(cidrs: string[]): BlockList {
  const list = new BlockList();
  for (const cidr of cidrs) {
    const [addr, bits] = cidr.split("/");
    const type = isIP(addr);
    if (type) list.addSubnet(addr, Number(bits), type === 6 ? "ipv6" : "ipv4");
  }
  return list;
}

async function inPublishedList(url: string, ip: string): Promise<boolean> {
  let cached = ipLists.get(url);
  if (!cached || cached.expires < Date.now()) {
    const res = await withTimeout(fetch(url, { headers: { accept: "application/json" } }));
    if (!res.ok) throw new Error(`ip list ${res.status}`);
    const cidrs = collectCidrs(await res.json());
    if (!cidrs.length) throw new Error("ip list empty");
    cached = { list: blockListFrom(cidrs), expires: Date.now() + IP_LIST_TTL_MS };
    ipLists.set(url, cached);
  }
  return cached.list.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}

async function reverseDnsMatches(ip: string, suffixes: string[]): Promise<boolean> {
  const hostnames = await withTimeout(dns.reverse(ip));
  for (const host of hostnames) {
    const h = host.toLowerCase().replace(/\.$/, "");
    if (!suffixes.some((s) => h.endsWith(s))) continue;
    // Forward-confirm: the hostname must resolve back to the same IP.
    const addrs = await withTimeout(dns.lookup(h, { all: true }));
    if (addrs.some((a) => a.address === ip)) return true;
  }
  return false;
}

const results = new Map<string, { status: VisitStatus; expires: number }>();

export type VisitStatus = "verified" | "unverified" | "spoofed";

/**
 * "verified" when the operator's documented check passes, "spoofed" when it
 * fails, "unverified" when the agent has no documented check or the check
 * could not run (timeout, list unavailable).
 */
export async function verifyAgent(agent: KnownAgent, ip: string | null): Promise<VisitStatus> {
  if (!agent.verify || !ip || !isIP(ip)) return "unverified";
  const key = `${agent.id}|${ip}`;
  const hit = results.get(key);
  if (hit && hit.expires > Date.now()) return hit.status;
  let status: VisitStatus;
  try {
    const ok =
      agent.verify.kind === "rdns"
        ? await reverseDnsMatches(ip, agent.verify.suffixes)
        : await inPublishedList(agent.verify.url, ip);
    status = ok ? "verified" : "spoofed";
  } catch {
    status = "unverified";
  }
  if (results.size > 2_000) results.clear();
  results.set(key, { status, expires: Date.now() + RESULT_TTL_MS });
  return status;
}

// --- Recording --------------------------------------------------------

const MAX_UNKNOWN_NAMES = 500;

function visitKey(secret: string, agentId: string, ip: string | null, now: Date): string {
  const hour = now.toISOString().slice(0, 13);
  return createHmac("sha256", secret).update(`${agentId}|${ip ?? "none"}|${hour}`).digest("base64url");
}

/**
 * Counts one visit, at most once per agent per visitor per hour. Stores an
 * HMAC of the IP address, never the address itself.
 */
export async function recordVisit(
  db: Kysely<any>,
  c: Classification,
  ip: string | null,
  secret: string,
  verify: (agent: KnownAgent, ip: string | null) => Promise<VisitStatus> = verifyAgent,
  now = new Date()
): Promise<"counted" | "duplicate"> {
  const agentId = c.kind === "known" ? c.agent.id : OTHER_AGENT_ID;
  const dedupe = c.kind === "known" ? agentId : `${OTHER_AGENT_ID}:${c.name}`;
  const key = visitKey(secret, dedupe, ip, now);

  const fresh = await sql`INSERT INTO agent_visit_dedupe (key) VALUES (${key}) ON CONFLICT DO NOTHING RETURNING 1`.execute(db);
  if (!fresh.rows.length) return "duplicate";

  const status = c.kind === "known" ? await verify(c.agent, ip) : "unverified";
  const day = now.toISOString().slice(0, 10);
  await sql`
    INSERT INTO agent_visits (day, agent_id, status, count) VALUES (${day}, ${agentId}, ${status}, 1)
    ON CONFLICT (day, agent_id, status) DO UPDATE SET count = agent_visits.count + 1
  `.execute(db);

  if (c.kind === "unknown") {
    await sql`
      INSERT INTO agent_unknown (name)
      SELECT ${c.name} WHERE (SELECT count(*) FROM agent_unknown) < ${MAX_UNKNOWN_NAMES}
      ON CONFLICT (name) DO UPDATE SET hits = agent_unknown.hits + 1, last_seen = now()
    `.execute(db);
  }

  // Keep the dedupe table small: drop keys older than a day now and then.
  if (Math.random() < 0.02) {
    await sql`DELETE FROM agent_visit_dedupe WHERE created_at < now() - interval '1 day'`.execute(db);
  }
  return "counted";
}

// --- Reading ----------------------------------------------------------

export type AgentSummaryRow = { id: string; name: string; operator: string; count: number; verifiable: boolean };

/** Visits per agent over the last `days` days, for the public panel. */
export async function agentSummary(db: Kysely<any>, days = 7): Promise<{ rows: AgentSummaryRow[]; other: number }> {
  const rows = await db
    .selectFrom("agent_visits")
    .select(["agent_id", "status"])
    .select(sql<number>`sum(count)::int`.as("total"))
    .where(sql<boolean>`day > current_date - ${days}::int`)
    .groupBy(["agent_id", "status"])
    .execute();

  let other = 0;
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (r.agent_id === OTHER_AGENT_ID) {
      other += r.total;
      continue;
    }
    const agent = KNOWN_AGENTS.find((a) => a.id === r.agent_id);
    if (!agent) continue;
    // Agents with a documented check count only checked visits; failed
    // checks are impostors and stay off the public numbers.
    if (agent.verify ? r.status !== "verified" : r.status === "spoofed") continue;
    totals.set(agent.id, (totals.get(agent.id) ?? 0) + r.total);
  }
  const summary = [...totals]
    .map(([id, count]) => {
      const a = KNOWN_AGENTS.find((k) => k.id === id)!;
      return { id, name: a.name, operator: a.operator, count, verifiable: Boolean(a.verify) };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { rows: summary, other };
}

/** Owner-only details: unknown agent names and impostor counts. */
export async function agentReview(db: Kysely<any>, days = 7) {
  const unknown = await db
    .selectFrom("agent_unknown")
    .select(["name", "hits", "first_seen", "last_seen"])
    .orderBy("last_seen", "desc")
    .limit(50)
    .execute();
  const spoofed = await db
    .selectFrom("agent_visits")
    .select(["agent_id"])
    .select(sql<number>`sum(count)::int`.as("total"))
    .where("status", "=", "spoofed")
    .where(sql<boolean>`day > current_date - ${days}::int`)
    .groupBy("agent_id")
    .execute();
  return { unknown, spoofed };
}
