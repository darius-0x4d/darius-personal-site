---
name: verify-site
description: Prove dariusmcfarland.com (Next.js + Sanity personal site) works the way a visitor uses it. Builds and serves a production build, drives home, blog, theme toggle, SEO routes, OG images, guestbook and studio in a real browser, and saves screenshots plus a text snapshot. Use after any dependency, Node, framework, or UI change, before opening a PR, and to diff behavior before and after an upgrade.
---

# Verify the site

Drive a production build of this repo in Chromium the way a visitor would. Each run saves evidence under `.verify/evidence/<run-id>/`, which is gitignored and survives cleanup.

All commands run from the repo root. Helpers live in `.claude/skills/verify-site/scripts/`.

## Launch

```bash
.claude/skills/verify-site/scripts/site.sh launch
```

This runs `pnpm install --frozen-lockfile`, `pnpm run build`, then `next start` on port 3000 (`VERIFY_PORT` overrides) in its own process group. It is ready when it prints `ready: http://localhost:3000`. Logs go to `.verify/run/{install,build,server}.log`.

- It forces `IS_TEMPLATE=false`. Without it, `pnpm run build` runs `lib/setup.mjs`, which deletes `lib/info.tsx` and `public/images` to reset the repo into a template. Launch fails if either path changed, and prints the restore command.
- It sets the public Sanity project `6bgd3hc5` and dataset `production`. Both are visible in every page's image URLs, so they are not secrets.
- Set `PNPM` to pin a pnpm build, e.g. `PNPM="npx -y pnpm@8.15.9"` when checking out a commit from before the `packageManager` field existed.
- It refuses a port it did not take. Never drive a server this skill did not start. Stop your own `pnpm dev` first.
- The host must be `localhost:3000` (or `:3333`): those are the only origins in the Sanity project's CORS list, and the Studio cannot load its login from any other origin.

## Doctor

```bash
.claude/skills/verify-site/scripts/site.sh doctor
```

Read-only. It checks that the server process is alive, that `GET /` returns 200 with the site's name, and that Sanity answers with the published post count. It also prints the commit, Node, Next and React versions. Run it first whenever a journey fails in a way you do not expect.

## Drive

```bash
VERIFY_RUN_ID=<name> node .claude/skills/verify-site/scripts/drive.cjs [journey ...]
```

With no journeys named, it runs all of them. Each prints `PASS` or `FAIL` with the reason, and the exit code is non-zero if any journey that ran failed. Rerunning some journeys under the same `VERIFY_RUN_ID` updates only those entries.

Journeys: `home`, `blog-list`, `blog-post`, `blog-missing`, `theme`, `seo`, `og-image`, `agents`, `guestbook-signed-in`, `guestbook`, `studio`. The [feature map](features/README.md) says what each proves and how a visitor reaches it.

Set `VERIFY_DATABASE_URL` to a throwaway Postgres (never production) before `launch` to exercise the guestbook and agent counters: `site.sh` migrates it and sets local-only auth values. Without it the guestbook shows "unavailable" and `agents` and `guestbook-signed-in` fail.

Drive a deployment instead of the local build with `VERIFY_BASE_URL=https://<deployment>`. Do this to confirm a preview deployment before merging.

Playwright resolves from the project or from the global `NODE_PATH`. On a machine without it, run `pnpm dlx playwright install chromium` once, then `NODE_PATH=$(pnpm root -g) node ...`.

## Evidence

Each run directory holds:

- `results.json`: per journey `pass`, `failures`, `observed` values (titles, counts, statuses, theme classes) and browser console errors.
- `snapshot.json`: the visible `<main>` text per page, whitespace-normalized, for before and after comparison.
- `*.png`: full-page screenshots, `og-image.png` as served, and `<journey>-error.png` when a journey throws.

Proof standards:

- Go through the real visitor path: click the nav and cards, do not jump to internal endpoints. `seo` and `og-image` fetch URLs directly because crawlers do.
- Check side effects against the source of truth. `blog-list` compares the cards on the page with Sanity's published post count.
- Keep a journey strict when the site is wrong. A known bug fails its journey and is listed in that feature's gotchas, so the baseline records it.

To compare an upgrade, capture a baseline on the old commit, then the candidate, then diff:

```bash
node .claude/skills/verify-site/scripts/compare.cjs .verify/evidence/<baseline> .verify/evidence/<candidate>
```

It exits 1 on any pass→fail change or changed page text, and lists new console errors. A journey that failed in both runs is not a regression.

## Cleanup

```bash
.claude/skills/verify-site/scripts/site.sh stop
```

Kills only the process group that `launch` started, using `.verify/run/server.pid`. It never touches `.verify/evidence/`. Run it after every run, including failed ones.

## Environment notes

- In a Claude Code cloud session the network allowlist must include `6bgd3hc5.api.sanity.io`, `cdn.sanity.io`, `fonts.googleapis.com` and `fonts.gstatic.com`. The `darius-personal-site` cloud environment already allows them.
- Node's HTTP client ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21). `site.sh` sets it when a proxy is configured. Code on the Edge runtime would bypass it; the site no longer uses it.
