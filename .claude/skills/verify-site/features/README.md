# Site verification map

The maintained list of what a visitor can do on dariusmcfarland.com and how `drive.cjs` proves each one. Read this index, then the feature file for the journey you are checking.

## Baseline preconditions

- A production build served by `site.sh launch` at `http://localhost:3000`, or a deployment passed as `VERIFY_BASE_URL`.
- `site.sh doctor` passes, including Sanity reachable with at least one published post.
- The browser starts with empty storage. Each journey gets a fresh context at 1280×900.

## Driving conventions

- Use roles and visible text first (`getByRole("heading", ...)`, link names). Fall back to structural selectors (`aside nav a`, `main a[href^="/blog/"]`) only where the markup has no accessible name, and note it in the feature's gotchas.
- Wait for `networkidle` before clicking anything that needs React (the theme toggle). Static links work before hydration.
- Do not assert on post titles or counts as literals. Read them from the page or from Sanity, because content changes.

## Proof and skip reporting

- Every journey records what it saw in `observed`, not only pass or fail.
- A journey that cannot run here (no network, needs login) is reported as failed with the reason. Do not mark it verified through a different path.

## Features

- [Home](./home.md): intro, timeline, social links, sidebar nav.
- [Blog](./blog.md): post list from Sanity, reading a post, missing-post 404.
- [Theme toggle](./theme.md): light and dark switch that persists across reloads.
- [SEO and social](./seo-and-social.md): robots.txt, sitemap.xml, per-post Open Graph image.
- [Guestbook](./guestbook.md): one entry per signed-in visitor, stored in Postgres (Neon in production).
- [Agent visits](./agents.md): aggregate crawler and AI-agent counts on the guestbook page.
- [Studio](./studio.md): embedded Sanity Studio at `/studio`.
