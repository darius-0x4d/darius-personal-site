# Blog

The blog lists published posts from Sanity as cards, newest first. Choosing a card opens the full post with its date, body and code blocks, and a link back to the list.

## Sub-features

- `blog-list` shows one card per published (`isArchived == false`) post.
- `blog-post` renders the post title, date, rich-text body and code blocks.
- `blog-back` returns to the list with "Return to All Posts".
- `blog-missing` answers an unknown slug with a 404 page.

## How to get to it (user POV)

- Choose `blog` in the sidebar.
- Choose a post card on `/blog`.
- Open `/blog/<slug>` directly, from search or a shared link.

## Driving it with drive.cjs

Preconditions: server healthy, Sanity reachable, at least one published post.

- **List.** Run `node drive.cjs blog-list`. It clicks `blog` from home, lands on `/blog`, and the title is `Blog | Darius McFarland`. The number of `main a[href^="/blog/"]` cards equals Sanity's `count(*[_type=="post" && isArchived==false])`.
- **Read.** Run `node drive.cjs blog-post`. It clicks the first card. The post `h1` equals the card's `h3`, `<main>` holds over 500 characters, and `observed.codeBlocks` counts `<pre>` elements.
- **Back.** The `Return to All Posts` link returns to `/blog`.
- **Missing.** Run `node drive.cjs blog-missing`. `/blog/verify-site-no-such-post` returns 404 and shows "This page could not be found."
- **Proof.** `blog-list.png`, `blog-post.png`, and the `blog-list` and `blog-post` entries of `snapshot.json`.

## Gotchas

- Posts are cached for an hour (`revalidate: 3600`). A post edited in Sanity can lag on a running server. Relaunch to see it.
- The post page does not filter `isArchived`, so an archived post still opens by direct URL. It is only hidden from the list and sitemap.
- The slug is interpolated into the GROQ query string rather than passed as a parameter.
