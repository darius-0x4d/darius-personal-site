# Studio

Sanity Studio is embedded at `/studio` for editing posts. It needs a Sanity login, so this map only proves the route is served.

## Sub-features

- `studio-route` serves `/studio` with status 200.

## How to get to it (user POV)

- Open `/studio` and sign in with the Sanity account.

## Driving it with drive.cjs

Preconditions: server healthy.

- **Open.** Run `node drive.cjs studio`. `/studio` returns 200.

## Gotchas

- Editing cannot be verified by an agent: it needs Darius's Sanity login. Do not claim the studio works beyond the route being served.
- Studio is client-rendered and large (around 900 kB of JavaScript). Sanity or React upgrades can break it while every other journey passes. Check it in a browser by hand after those upgrades.
