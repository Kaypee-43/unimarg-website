# UniMarg Website

Marketing website for **UniMarg Higher Education Consultancy**, Ahmedabad.

## Stack

Plain static HTML, CSS and JavaScript. No build step, no dependencies, no framework.
Open `index.html` in a browser to preview locally.

## Structure

| File | Purpose |
|---|---|
| `index.html` | Home: hero, client wall, services overview, the UniMarg Way, why UniMarg |
| `services.html` | Ten practice areas with deliverables |
| `about.html` | Story, vision and mission, principles, leadership, career |
| `contact.html` | Contact details, map, enquiry form |
| `404.html` | Custom not-found page |
| `styles.css` | Shared design system for all pages |
| `script.js` | Mobile nav, scroll reveal, Formspree form handler |
| `vercel.json` | Canonical host redirect, security headers, cache policy, preview noindex |
| `robots.txt` | Crawl directives, sitemap pointer, explicit AI crawler allows |
| `sitemap.xml` | Four page URLs |
| `llms.txt` | Plain-text site summary for AI crawlers (experimental) |
| `og-image.png` | 1200x630 social share card |
| `favicon.ico`, `apple-touch-icon.png` | Site icons |

## Brand

| Token | Value |
|---|---|
| Blue | `#189FDA` |
| Blue (dark) | `#0F7EB2` |
| Gold | `#F2C10E` |
| Gold (deep) | `#D9AC00` |
| Ink | `#16303E` |
| Tint | `#F0F8FC` |

Fonts: Bricolage Grotesque (display), Archivo (body), both via Google Fonts.

## Deployment

Connected to Vercel. Any commit pushed to `main` deploys automatically.

## Gated downloads (Knowledge Centre source PDFs)

The guide source PDFs are not public files. They live in a private Vercel Blob
store and are released only after a visitor submits the lead form once, which
sets a signed 30-day cookie (`um_gate`). Two serverless functions in `/api`
handle this: `lead.js` captures the lead (forwards to the existing BD CRM plus
Formspree) and issues the cookie; `download.js` streams a PDF from Blob only when
the cookie is valid, else redirects back to the guide. The popup lives in
`script.js` and the allow-list of documents in `api/_gate.js`.

Required Vercel setup (a code deploy alone will not provision these):
- A **Blob store** (creates `BLOB_READ_WRITE_TOKEN` automatically).
- An environment variable **`GATE_SECRET`** (any long random string) used to sign
  the cookie.
- The 10 PDFs uploaded into the store, once, via `node scripts/upload-pdfs.mjs`
  (run it before removing the public `/docs` files; see the script header).

## SEO / GEO / AEO

Audited with the `seo-geo-aeo` skill. Baseline before fixes: SEO 4/10, GEO 3/10,
AEO 2/10.

Implemented: canonical tags, Open Graph and Twitter cards, JSON-LD
(Organization/ProfessionalService, WebSite, LocalBusiness, BreadcrumbList,
ItemList of Services, FAQPage, Person), robots.txt, sitemap.xml, favicon set,
custom 404, security and cache headers, `fonts.gstatic.com` preconnect,
seven-question FAQ on the services page, heading-order fix on contact.

All canonical URLs and schema `@id` values use `https://unimarg.in`. If the
production host changes, update the head block of every HTML page plus
`sitemap.xml`, `robots.txt`, `llms.txt` and `vercel.json`.

## Open items

- [ ] **Point the `unimarg.in` domain here.** Canonical tags already declare it.
      Until DNS cuts over, `vercel.json` serves `X-Robots-Tag: noindex` on
      `*.vercel.app`, so the site will not be indexed anywhere.
- [ ] Add founder bios and credentials to the three leadership cards in
      `about.html`. They currently show a name and job title only, which is the
      weakest E-E-A-T signal on the site.
- [ ] Add `sameAs` social profile URLs (LinkedIn at minimum) to the Organization
      schema in `index.html`.
- [ ] Verify the FAQ answers in `services.html` are factually correct before the
      site goes live. They were drafted from existing site copy.
- [ ] Register the site in Google Search Console and Bing Webmaster Tools, submit
      the sitemap, and add GA4.
- [ ] Claim and complete the Google Business Profile for the Jagatpur office.
- [ ] Build out an Insights or Case Studies section. Total site content is around
      2,200 words, which is too thin to be cited by generative search engines.
- [ ] Optional: convert PNG/JPG assets to WebP (304KB total today).
- [ ] Optional: enable `"cleanUrls": true` in `vercel.json` to drop `.html` from
      URLs. Requires updating every internal link and breaks local file preview.
