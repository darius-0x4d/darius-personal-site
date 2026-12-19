# Studio

Sanity Studio is embedded at `/studio` for editing posts. Editing needs a Sanity login, so this map proves the Studio boots to its login screen without errors.

## Sub-features

- `studio-route` serves `/studio` with status 200.
- `studio-boot` boots the Studio and reaches the login screen with no error screen.

## How to get to it (user POV)

- Open `/studio` and sign in with the Sanity account.

## Driving it with drive.cjs

Preconditions: server healthy.

- **Open.** Run `node drive.cjs studio`. `/studio` returns 200.
- **Boot.** After `networkidle`, the page shows a login prompt ("Choose login provider") and contains no error message (`observed.studioText`).
- **Proof.** `studio.png`.

## Gotchas

- The origin must be in the project's CORS list (`localhost:3000` or `localhost:3333`). From any other origin the Studio shows a CORS error screen.
- Editing cannot be verified by an agent: it needs Darius's Sanity login. Do not claim the studio works beyond the route being served.
- Studio is client-rendered and large (around 900 kB of JavaScript). Sanity or React upgrades can break it while every other journey passes. Check it in a browser by hand after those upgrades.
- Sanity 6 loads `core.sanity-cdn.com/bridge.js` and its Inter fonts from `design-system-static.sanity.io`. `next.config.js` gives `/studio` and `/local-studio` a CSP that allows those two hosts; the rest of the site keeps the stricter one. A CSP violation in the studio console after an upgrade means Sanity added a host: allow it in the studio CSP only.
- A cloud session that does not allow those hosts logs `ERR_TUNNEL_CONNECTION_FAILED` for them. That is the session network, not the site.
