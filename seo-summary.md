# SEO / discoverability summary

## Current state
- Repo: `Nabibullo/bao-chinese-app`, private on GitHub.
- Main page `index.html` has:
  - `<meta name="description">` with a Russian description.
  - `<meta name="theme-color">`.
  - viewport meta for mobile.
  - favicon at `/favicon.svg` (root-level file was added and pushed).
  - manifest at `/manifest.webmanifest` (PW A manifest added and pushed).
- No Open Graph (`og:`) tags, no Twitter Card tags, no canonical link, no structured data.

## Implications
- Private repo means the site is not directly served from GitHub Pages or a public CDN right now. The code is versioned in a private repo, but there is no public URL to serve `index.html`.
- Even if a public URL were available, richer sharing previews (links in messengers, social) need `og:title`, `og:description`, `og:image`, `twitter:card`, etc.
- SEO crawlability from search engines also needs the site to be publicly reachable and ideally have a robots.txt and sitemap if there are many pages. This app is a SPA, so crawlable routes are server-side API routes, not separate HTML pages.

## What could be added later
- Open Graph and Twitter Card meta tags in `index.html`.
- A `robots.txt` if the site becomes publicly served.
- A sitemap only if there are real crawlable pages (currently not the case for a SPA).

## Conclusion
Adding SEO metadata is possible, but there is no public URL yet, so these tags would not take effect until the site is hosted somewhere public. The repo itself is not a public site.
