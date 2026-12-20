# Home

The landing page introduces Darius, shows a short career timeline, and links to Twitter, GitHub and LinkedIn. The sidebar nav reaches home and blog from every page, plus guestbook when a database is configured.

## Sub-features

- `home-intro` shows the name as the page's `h1`.
- `home-timeline` shows the "How'd I get here?" timeline.
- `home-social` shows three external links that open in a new tab.
- `nav` lists `home` and `blog` in the sidebar, and `guestbook` too when a database is configured.

## How to get to it (user POV)

- Open `/`.
- Choose `home` in the sidebar from any page.
- Choose the "D" logo in the sidebar.

## Driving it with drive.cjs

Preconditions: server healthy per `site.sh doctor`.

- **Open.** Run `node drive.cjs home`. `GET /` returns 200 and the `h1` reads `Darius McFarland`.
- **Sections.** Headings `How'd I get here?` and `Hit me up` are visible.
- **Social.** `main a[target="_blank"]` yields exactly three hrefs (Twitter, GitHub, LinkedIn), recorded in `observed.socialLinks`.
- **Nav.** `aside nav a` texts are exactly `home,blog` without a database, `home,blog,guestbook` with one.
- **Proof.** `home.png` full page, and the `home` entry of `snapshot.json`.

## Gotchas

- The name and bio come from `lib/info.tsx`. A build without `IS_TEMPLATE=false` replaces them with "Your Name", and the `h1` check fails. `site.sh launch` guards this.
- The console logs a 404 for `/_vercel/insights/script.js` on any non-Vercel host. That is Vercel Analytics expecting the platform, not a bug.
