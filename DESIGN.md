# DESIGN.md — UniMarg landing pages

Purpose: tell any AI coding agent how a UniMarg page should look, so generated UI matches the live site (unimarg.in) on the first pass. Keep this file in the repo root. CLAUDE.md points the agent here before it builds any page or component. All tokens below are the site's real values from `styles.css`; use the CSS variables, do not hard-code hexes.

Context: UniMarg is a boutique higher-education consultancy in India. Audience is university founders, trustees and institutional leaders. The feel reads trustworthy, established and calm, never startup-flashy.

## Brand voice in UI
- Confident and understated. Whitespace and typography carry the weight, not loud colour.
- Taglines in rotation: "Every great institution begins with a clear marg.", "Developing Institutions. Delivering Impact.", "One partner. The entire journey."
- House rules everywhere: no em dashes (use "to" for ranges), no stock imagery, no individual author byline (attribute to UniMarg Higher Education Consultancy).

## Colour (from :root)
- `--blue:#189FDA` brand blue. Accents, active states, focus rings, decorative SVG strokes.
- `--blue-dark:#0F7EB2` primary buttons, links, eyebrows. Hover darkens to `#0A6A96`.
- `--ink:#16303E` headings. `--body:#46525B` body text. `--grey:#6E7075` muted labels.
- `--gold:#F2C10E` / `--gold-deep:#D9AC00` secondary accent only (step numbers, thin top rule). Never a CTA fill.
- `--paper:#FFFFFF` base. `--tint:#F0F8FC` alternating sections and cards. `--line:#E3EAEE` hairlines.
Rules: one primary action colour per screen. No pure black text. Gold is a garnish, not a button. Body text meets WCAG AA (4.5:1).

## Typography
- Display (headings, eyebrows, buttons, tags): `--display: "Bricolage Grotesque"`. Headings `line-height:1.15; letter-spacing:-.01em`, weight 600 to 700.
- Body: `--sans: "Archivo"`, weight 400, `line-height:1.65`, base `16.5px`.
- Eyebrow label: display, 600, `.82rem`, `letter-spacing:.14em`, uppercase, `--blue-dark`. One above each section heading.
- Never more than two weights on a view. No all-caps for long text; letter-spaced labels only.

## Layout and spacing
- `.wrap{max-width:1140px;margin:0 auto;padding:0 24px}`. Never exceed 1140px content width.
- Section padding roughly 96px top/bottom desktop, about 56px mobile. Generous vertical rhythm.
- Grid: 12 columns desktop, single column mobile. Cards in rows of 3 desktop, 1 mobile.

## Components (match existing classes)
- Primary button `.btn.btn-blue`: `--blue-dark` fill, white text, **pill** `border-radius:999px`, `padding:13px 26px`, display font 600. Hover lifts `translateY(-2px)` + `--shadow`, fill to `#0A6A96`. The radius is a pill, not 8px.
- Ghost button `.btn-ghost`: transparent fill, `--ink` text and border; white on dark bands.
- Card `.card`: white, `1px var(--line)` border, `--radius:14px`, `padding:30px 28px`, no shadow at rest, `--shadow` + `translateY(-4px)` on hover.
- Shadow: only `--shadow: 0 10px 30px rgba(22,48,62,.08)`. No heavier drop shadows.
- Forms: white card, single column, labels above inputs, min 44px input height, focus ring `box-shadow:0 0 0 3px rgba(24,159,218,.15)` + `--blue` border. Readable error states, never red placeholder text.

## Landing page structure (default)
1. Hero: one tagline as the single h1, one supporting line, one primary CTA.
2. Trust strip: client logos or a one-line credibility statement.
3. Services / the journey: 3 to 6 cards, idea to implementation.
4. Proof: outcomes, numbers or a short case note.
5. About / why boutique.
6. Final CTA band (dark or blue background, white text, one button).
7. Footer: contact, links, legal.

## Do not
- No gradients as fill, no neon, no glassmorphism on content (the existing glow tokens are for hero decoration only).
- No more than one primary CTA colour per view. No gold buttons.
- No emoji in headings or buttons. No em dashes anywhere.
- No dense hero paragraph; two lines maximum.
- No horizontal scroll on mobile.

## Accessibility (required)
- Every image has alt text. Every form field has a visible label.
- Visible focus state on all interactive elements (`outline:3px solid var(--blue)` pattern already in use).
- Tap targets at least 44x44px. Contrast AA minimum.

## Before delivering any page (QA gates)
- Exactly one H1; clean H2/H3 hierarchy.
- JSON-LD parses; canonical, robots, viewport, OG and Twitter tags present; GA4 `G-KMBP1VBRB7`.
- Run the seo-geo-aeo and UI/UX Pro Max skills (QA only; never let UI/UX Pro Max's generic style override the tokens above).
- Em-dash scan returns zero.
