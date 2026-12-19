# Guestbook

Visitors sign in with Google and leave a message. The database behind it (PlanetScale) was retired, so the page still renders with a sign-in button and no entries. It is not linked from the nav but is in the sitemap.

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

- Without `NEXTAUTH_SECRET` and `DATABASE_URL` the server logs `NO_SECRET` and a failed database query on every request. The page swallows both, so it still returns 200.
- Signing in and posting cannot be verified anywhere until a database is restored.
- Tailwind 4 applies `translate-*` as the CSS `translate` property, separate from `transform`. tailwindcss-animate keyframes set `transform`, so slide offsets that cancelled the centering translate in v3 add to it in v4 and the dialog flies in from a corner. `dialog.tsx` no longer uses them.
