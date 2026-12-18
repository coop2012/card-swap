# Card Swap

Scan, value and trade baseball cards with friends.

- **Site:** static HTML/CSS/JS (`index.html`, `app.js`, `style.css`), hosted on GitHub Pages.
- **Backend:** Supabase project `card-swap` — accounts, `cards`, `wants`, `offers` tables with row level security, the `make_offer` and `respond_offer` functions, and the public `card-photos` storage bucket.
- **Camera:** the Scan card button uses the browser camera (`getUserMedia`), which needs HTTPS (GitHub Pages provides it).

Card Swap never handles money; cash in an offer is paid in person.
