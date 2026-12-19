# SEO and social

Crawlers and social networks read `robots.txt`, `sitemap.xml`, and each post's Open Graph image, which is generated on request.

## Sub-features

- `robots` allows everything except `/studio/` and `/local-studio/`, and points at the sitemap.
- `sitemap` lists `/`, `/blog`, `/guestbook` and every published post.
- `og-image` renders a 1200×630 PNG card for a post at `/blog/og/<slug>?slug=<slug>`.

## How to get to it (user POV)

- A crawler fetches `/robots.txt` and `/sitemap.xml`.
- A social network fetches the post page's `og:image`, or `/blog/og/<slug>` when the post has no main image.

## Driving it with drive.cjs

Preconditions: server healthy, Sanity reachable.

- **Robots.** Run `node drive.cjs seo`. `/robots.txt` returns 200 and contains `Disallow: /studio/`.
- **Sitemap.** `/sitemap.xml` returns 200 and at least one `<loc>` contains `/blog/`. All URLs are in `observed.sitemapUrls`.
- **OG image.** Run `node drive.cjs og-image`. It reads the first post's slug from `/blog`, fetches `/blog/og/<slug>?slug=<slug>`, and expects 200 with `image/png`. The bytes are saved as `og-image.png`.
- **Proof.** `results.json` entries for `seo` and `og-image`, the `seo` entry of `snapshot.json`, and `og-image.png`.

## Gotchas

- The route reads the slug from the `?slug=` query, but post metadata links to `/blog/og/<slug>` with no query. That fallback URL is only used for posts without a main image.
- The route runs on the Node.js runtime and reads its fonts from `public/fonts` with `fs`. `next.config.js` lists those fonts in `outputFileTracingIncludes`; if a deployment's OG image fails while local passes, check that entry first.
- The post metadata links to `/blog/og/<slug>`; the route also accepts the older `?slug=<slug>` form. An unknown slug returns 404.
- Before the Next 16 upgrade the route used the Edge runtime, which bypassed the cloud session proxy and returned 500 locally. Baselines from that era show `og-image` failing for that reason only.
