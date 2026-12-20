# Agent visits

The guestbook page shows how often crawlers and AI agents read the site over the last 7 days. `proxy.ts` recognizes them by user-agent on real pages only (`/`, `/blog`, `/blog/<slug>`, `/guestbook`, `/robots.txt`, `/sitemap.xml`) and counts each agent once per visitor per hour.

## Sub-features

- `agents-count` a known agent's visit adds one to its row.
- `agents-dedupe` the same agent, visitor and hour counts once.
- `agents-verify` agents with a documented check (Anthropic's published IP list; Google, Bing and Apple by reverse DNS) count only when the check passes. Failed checks are impostors, shown only to the owner.
- `agents-unknown` a self-declared bot not on the list adds to "Other bots"; its name goes to the owner's review list, never the public panel.
- `agents-ignore` browsers, generic clients (curl, python-requests) and paths that are not pages (`/wp-admin`) are never counted.

## How to get to it (user POV)

- Choose `Sign the Guestbook`'s page, `/guestbook`, and scroll to "Agents reading this site". The owner, signed in with GitHub, also sees "Owner only: agent review".

## Driving it with drive.cjs

Preconditions: `VERIFY_DATABASE_URL` set to a throwaway Postgres before `site.sh launch` (it runs the migrations).

- Run `node drive.cjs agents`. It reads the panel, sends visits as GPTBot (twice, same IP), an unknown "VerifySiteBot", a ClaudeBot claim from a documentation-range IP, Chrome, curl and GPTBot to `/wp-admin`, waits 2s, then reads the panel again.
- Expected deltas: GPTBot +1, Other bots +1, ClaudeBot 0, total +2, and "VerifySiteBot" absent from the page (`observed.delta`).
- **Proof.** `agents.png` and `observed.delta`. To see the stored rows: `psql "$VERIFY_DATABASE_URL" -c "select * from agent_visits"`.

## Gotchas

- Locally the journey sets `x-real-ip` to pick the visitor IP. On Vercel the platform sets that header, so a client cannot choose its IP there.
- The ClaudeBot claim is recorded as `spoofed` when Anthropic's list loads, or `unverified` when it cannot be fetched. Either way it stays off the public count, which is what the journey checks.
- Counting runs after the response (`event.waitUntil`), so read the panel after a short wait.
- Unit tests for classification, CIDR matching, dedupe and the summary: `TEST_DATABASE_URL=... pnpm test`.
