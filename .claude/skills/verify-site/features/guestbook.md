# Guestbook

Visitors sign in with GitHub or Google and leave one message each, which they can edit or delete. Entries live in Postgres (Neon in production). The page also shows the agent-visit panel (see [Agent visits](./agents.md)). The sidebar links to it, and the sitemap lists it, only when a Postgres URL is configured, so visitors never reach the "unavailable" page from the nav.

## Sub-features

- `guestbook-page` serves `/guestbook` with its heading.
- `guestbook-signin` opens a sign-in dialog offering GitHub and Google to a signed-out visitor.

## How to get to it (user POV)

- Open `/guestbook` directly or from the sitemap.

## Driving it with drive.cjs

Preconditions: server healthy. No auth secrets or database are needed for the signed-out view.

- **Open.** Run `node drive.cjs guestbook`. `/guestbook` returns 200 and the `h1` reads `Guestbook`.
- **Signed out.** After `networkidle`, choose `Sign the Guestbook`. A dialog named `Sign In` opens, finishes its open animation, and sits centered in the viewport within 2px (`observed.dialogCenterOffset`). It offers `Sign in with GitHub` and `Sign in with Google` (`observed.providers`). The journey does not follow either provider.
- **Proof.** `guestbook.png` and the `guestbook` entry of `snapshot.json`.

## Gotchas

- Without a database (`POSTGRES_URL`/`DATABASE_URL`) the page says "The guestbook is unavailable right now" and still returns 200. With one that is unreachable, it logs `guestbook unavailable:` and shows the same message.
- Sessions from before December 2026 carry no account ID; those visitors must sign in again before they can post.
- Tailwind 4 applies `translate-*` as the CSS `translate` property, separate from `transform`. tailwindcss-animate keyframes set `transform`, so slide offsets that cancelled the centering translate in v3 add to it in v4 and the dialog flies in from a corner. `dialog.tsx` no longer uses them.

## Signed in (local build only)

- Run `node drive.cjs guestbook-signed-in` with `VERIFY_DATABASE_URL` set. It mints a session cookie with the local-only `NEXTAUTH_SECRET` from `site.sh`, so no real GitHub or Google account is involved, and it refuses to run against `VERIFY_BASE_URL`.
- It signs a message containing `<b>` markup and a hidden bidi override, then checks the entry shows the markup as text (no `<b>` element) with the override removed; an immediate edit shows the cooldown message; a visitor sees no `Remove` buttons; the owner (`github:121631245`) sees `Remove` buttons and "Owner only: agent review"; deleting removes the visitor's entry.
- **Proof.** `observed.shownEntry`, `observed.cooldownMessage`, `guestbook-owner.png`.
- Rules live in SQL in `lib/guestbook-store.ts` (one entry per account, 30s cooldown, 10 edits a day, owner removal blocks the account) and are unit-tested in `tests/`.
