# Fileaholic Brand Guidelines

Version 1.0 · Task 1 (2026-11-11). The brand kit lives in [`/brand`](brand/).
Design tokens in [`brand/tokens/brand-tokens.json`](brand/tokens/brand-tokens.json)
are the source of truth.

![Fileaholic brand sheet](brand/previews/brand-sheet.png)

---

## 1. Brand concept

**Fileaholic** is a document-productivity platform for people who get a lot
done with files. The name is playful ("-aholic"). The identity balances it
with precision and calm, so the product reads as a serious, trustworthy tool
that is also enjoyable to use.

| We want to feel | Expressed through |
|---|---|
| Simple | One geometric mark, two brand colours, generous white space |
| Productive and fast | Sheets in motion in the mark; forward-pointing 45° fold; tight, confident wordmark |
| Reliable and professional | Deep Ink neutrals, a disciplined palette, accessible contrast |
| Innovative and technological | Electric Folio Indigo with a Flow Mint accent: a modern SaaS palette, distinct from the red PDF-utility look of the category |

### The mark: "Folio F"

An F monogram built from document sheets:

- **Stem:** the spine that holds files together (organisation).
- **Top sheet with folded corner:** unmistakably a document. The 45° fold
  doubles as a forward "next" cut (speed, progress). The fold is the only
  accent-coloured element, the moment of *transformation*.
- **Middle sheet:** shorter and lighter, sliding out of the spine: files
  moving, being processed and organised.

The F is built from simple primitives on a 64-unit grid: 12-unit bars, 6-unit
radii and one 45° cut. That keeps it legible at 16 px and easy to reproduce.
No literal paper clip, PDF badge or folder.

### The wordmark

`fileaholic` in lowercase Inter Bold, tracked −2.5% and converted to outlines,
so it never depends on an installed font. The two **i-dots are Folio Indigo**:
a quiet signature that ties the wordmark to the mark. Lowercase keeps the long
name friendly and compact.

### The mark as the capital F

In the **horizontal** and **compact** lockups the mark *is* the capital F of the
name: it is followed directly by `ileaholic`, so the logo reads as one word,
**Fileaholic**, never "F fileaholic". The construction is typographic, not
eyeballed (see `initialLockup()` in `build-brand.mjs`):

- the cap height of `ileaholic` (Inter cap height, the height of l and h)
  equals the height of the F, and both share the same baseline;
- the gap between the F and the i is Inter's own F-to-i spacing (the F's right
  side-bearing plus the −2.5% tracking).

The stacked **primary** lockup keeps the full lowercase wordmark under the mark,
and the **wordmark-only** file keeps its own `f`, because there the mark is not
standing in for the first letter.

In running text, write the name **Fileaholic** (capital F, one word). Never
"FileAholic", "File-aholic" or "FILEAHOLIC" (all-caps is allowed only inside
uppercase UI labels).

---

## 2. Logo variations

All variants are generated from one definition by
`brand/scripts/build-brand.mjs`, so they are always consistent.

| Variant | Use for | Files (`brand/logo/` unless noted) |
|---|---|---|
| **Primary** (stacked: icon above wordmark) | Splash screens, about pages, print, social banners | `fileaholic-logo-primary-light.svg`, `-dark.svg` |
| **Horizontal** (mark as capital F + `ileaholic`) | Default: website header, emails, documents | `fileaholic-logo-horizontal-light.svg`, `-dark.svg`, `-mono-black.svg`, `-mono-white.svg` |
| **Compact** (same lockup, cropped tight) | Tight spaces 20–32 px tall: mobile headers, toolbars | `fileaholic-logo-compact-light.svg`, `-dark.svg` |
| **Icon only** | Avatars, loading states, when the name is already present | `fileaholic-icon-light.svg`, `-dark.svg`, `-mono-black.svg`, `-mono-white.svg` |
| **Wordmark only** | Rare: legal lines, co-branding where the mark appears elsewhere | `fileaholic-wordmark-light.svg`, `-dark.svg` |
| **App icon** (tile) | App launchers, PWA, store listings | `brand/app-icon/fileaholic-app-icon.svg`, PNGs 16–1024 |
| **Maskable app icon** | Android adaptive icons (mark inside the 80% safe zone) | `brand/app-icon/fileaholic-app-icon-maskable.svg` |
| **Favicon** | Browser tabs | `brand/app-icon/favicon.svg`, `favicon.ico` (16/32/48) |

`-light` = for **light backgrounds**. `-dark` = for **dark backgrounds**.
PNG exports are in `brand/logo/png/` and `brand/app-icon/png/`. Use SVG
wherever possible.

---

## 3. Logo usage rules

- **Clear space:** keep free space around the logo equal to **the height of
  the mark's top sheet** (12/64 of the icon height; about ¼ of the logo height
  for the horizontal lockup). Nothing else may enter this area.
- **Minimum sizes:**

  | Variant | Minimum height |
  |---|---|
  | Horizontal | 20 px (print: 6 mm) |
  | Compact | 20 px |
  | Primary (stacked) | 48 px |
  | Icon / favicon | 16 px |

  Below 20 px, use the icon.
- **Backgrounds:**
  - Use the light version on white, Paper (#F5F6FB) and light photos.
  - Use the dark version on Ink, Night and dark photos.
  - On Folio Indigo or other mid-tones, use the mono-white version.
  - Ensure at least 3:1 contrast between the logo and its background.
- **Colour:** only the supplied colourways: full colour, mono black, mono white.
- **In the app:** use `<BrandLogo />` (`frontend/src/components/BrandLogo.jsx`).
  Never import logo files ad hoc.

### Incorrect usage

![Incorrect logo usage](brand/previews/logo-misuse.png)

Do not:
- stretch, squash, rotate or skew the logo
- recolour it outside the palette, or apply gradients to the outline mark
- place the light version on dark or busy backgrounds
- add shadows, glows, outlines or effects
- retype the wordmark or change its case
- re-space or rearrange the icon and wordmark
- use the logo below the minimum size
- put the logo inside another shape (the app tile is the only container)

---

## 4. Colour

### Strategy

- **Folio Indigo (primary).** Electric blue-violet signals technology and
  innovation. Blue undertones carry trust and reliability. It is deliberately
  **not red**: red is the established colour of PDF utilities, including
  iLovePDF. Indigo makes Fileaholic recognisable in the category and avoids
  any confusion with competitors.
- **Ink (secondary).** A deep blue-black rather than pure black. It reads as
  professional and gives the neutrals a coherent, slightly cool temperature.
- **Flow Mint (accent).** A small, energetic counterpoint that represents
  "done / transformed" (the fold of the mark). It is decorative only on light
  backgrounds; for text use **Accent Strong**.
- **Neutrals** are all tinted toward Ink, so the interface never looks grey and
  generic.
- **Status colours** are tuned for WCAG AA in each theme, not taken from a
  default framework palette.

Ratio of use: neutrals about 80%, Folio Indigo about 15% (actions, links,
highlights), Flow Mint and status colours under 5%.

### Brand colours

| Name | HEX | Role |
|---|---|---|
| Folio Indigo | `#4A3AFF` | Primary: actions, links, brand moments |
| Indigo Hover | `#3C2DE6` | Hover / pressed |
| Indigo Active | `#3022C4` | Active |
| Indigo Light | `#8C82FF` | Primary on dark backgrounds; mark tint |
| Indigo Subtle | `#EEEDFF` | Tinted backgrounds, selected states |
| Ink | `#0E1330` | Secondary: text, dark surfaces |
| Flow Mint | `#12D6B0` | Accent (decorative, the fold) |
| Accent Strong | `#077A66` | Accent as text on light backgrounds |

### Theme tokens

The light theme is the default. Since Task 2 users can choose Light, Dark or
System in the header (stored per browser); every screen is built on these tokens.

| Token (`--fh-color-*`) | Light | Dark |
|---|---|---|
| `bg` (main background) | `#FFFFFF` | `#0A0E1F` |
| `bg-secondary` | `#F5F6FB` (Paper) | `#10152B` |
| `surface` (cards) | `#FFFFFF` | `#161C36` |
| `surface-raised` | `#FFFFFF` | `#1D2443` |
| `surface-sunken` | `#EEF0F7` | `#0D1226` |
| `text` (primary text) | `#0E1330` | `#F1F3FA` |
| `text-secondary` | `#4B5470` | `#B4BAD3` |
| `text-tertiary` | `#636B88` | `#8C93AF` |
| `text-on-primary` | `#FFFFFF` | `#0A0E1F` |
| `border` (dividers) | `#DFE3EE` | `#2A3152` |
| `border-strong` (inputs, controls) | `#858CA6` | `#6B739A` |
| `primary` | `#4A3AFF` | `#8C82FF` |
| `primary-hover` | `#3C2DE6` | `#A39BFF` |
| `primary-subtle` | `#EEEDFF` | `#1F1F4A` |
| `success` / `success-subtle` | `#0E7C4F` / `#E6F6EE` | `#3DD68C` / `#0F2A20` |
| `warning` / `warning-subtle` | `#9A5B00` / `#FDF3E1` | `#F5B840` / `#2D2210` |
| `error` / `error-subtle` | `#C8253A` / `#FDECEE` | `#FF7A88` / `#33151C` |

### Accessibility

`node brand/scripts/check-contrast.mjs` verifies 28 text and UI pairs per
theme against WCAG 2.1. **All 56 pass AA**:
- text: ≥ 4.5:1
- input borders and focus rings: ≥ 3:1

Examples:

| Pair | Light | Dark |
|---|---|---|
| Body text on background | 18.2:1 | 17.3:1 |
| Secondary text | 7.5:1 | 10.0:1 |
| Primary button label | 6.3:1 | 6.2:1 |

Flow Mint (`#12D6B0`) and `border` are decorative only. Never use them to
convey information on light backgrounds.

---

## 5. Typography

| Script | Typeface | Why |
|---|---|---|
| Latin: English, French, Spanish (incl. é è à ç ñ ü œ « » € etc.) | **Inter** (variable 100–900) | Designed for screens; excellent legibility at small UI sizes; tabular figures; complete Latin Extended coverage; neutral and professional |
| Arabic | **IBM Plex Sans Arabic** (400/500/600/700) | A modern, open Naskh-influenced sans designed to sit next to grotesque Latin faces. Clear letterforms and generous counters; supports Arabic, Persian and Urdu |

Both fonts are SIL Open Font License 1.1 and **self-hosted**
(`frontend/src/styles/fonts.css`): no third-party font CDN, so they work
offline and don't leak visits. `unicode-range` downloads only the subsets a
page uses, so Arabic files load only when Arabic text appears.

Font stack (`--fh-font-sans`):

```
'Inter', 'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Noto Sans Arabic', Arial, sans-serif
```

### Type scale (tokens)

| Role | Size | Weight | Line height | Tracking (Latin) |
|---|---|---|---|---|
| Display / hero | 48 px (`--fh-text-display`) | 700 | 1.2 | −0.02em |
| H1 | 36 px | 700 | 1.2 | −0.02em |
| H2 | 28 px | 700 | 1.2 | −0.02em |
| H3 | 20 px | 600 | 1.3 | −0.01em |
| Body large | 18 px | 400 | 1.5 | 0 |
| Body | 16 px | 400 | 1.5 | 0 |
| Buttons | 14–16 px | 600 | 1 | 0 |
| Navigation | 14–15 px | 500 | 1.4 | 0 |
| Labels | 14 px | 500 | 1.4 | 0 |
| Small / captions / legal | 12 px | 400 | 1.4 | 0 (UPPERCASE labels +0.08em) |

### Arabic and RTL

- Use `lang="ar"` and `dir="rtl"` on Arabic content. `tokens.css` then
  applies the Arabic-first stack and a **1.7** line height, because Arabic
  marks and ascenders need more vertical room.
- **Never apply negative letter-spacing to Arabic.** Tracking breaks cursive
  joining; `:lang(ar)` resets it to 0. Do not use `text-transform` or
  synthetic italics with Arabic.
- Arabic body text should be at least 16 px. Weights 400–700 only; use 600 for
  emphasis rather than 700 in long text.
- For future RTL layouts (Task 2+): build with logical CSS properties
  (`margin-inline-start`, `padding-inline`, `inset-inline-end`,
  `text-align: start`) so layouts mirror automatically.
- Icons that imply direction (arrows, "next") must be mirrored in RTL. **The
  logo is never mirrored.**
- Numbers: Western digits (0–9) are the default in all languages.

---

## 6. Spacing, radius and elevation

- **4-px base grid:** `--fh-space-1` (4) … `--fh-space-16` (64). Use 8 / 16 /
  24 / 32 for most layout gaps.
- **Radius:**

  | Token | Size | Use |
  |---|---|---|
  | `--fh-radius-sm` | 6 | inputs, chips |
  | `--fh-radius-md` | 10 | buttons |
  | `--fh-radius-lg` | 14 | cards |
  | `--fh-radius-xl` | 20 | modals, hero panels |
  | `--fh-radius-pill` | — | badges |

  These echo the mark's 6-unit radius.
- **Elevation:** `--fh-shadow-sm/md/lg`, tinted with Ink rather than pure black.
- **Focus:** `--fh-focus-ring` (3 px, Indigo at 28%). Always visible; never
  remove outlines without a replacement.

## 7. Light and dark theme guidance

- **Light** (default) is Paper and white surfaces, Ink text, Indigo actions.
  Use for the marketing site and the tool workspace.
- **Dark** is Night (`#0A0E1F`) with raised Indigo-tinted surfaces. Primary
  becomes **Indigo Light** (`#8C82FF`) with dark text on primary buttons,
  because white on Indigo Light fails contrast. Enable it with
  `<html data-theme="dark">`.
- Logos: use the `-dark` variants on dark surfaces. The app icon and favicon
  work on both.
- Do not invert images or the logo with CSS filters. Use the supplied variant.

## 8. Asset directory structure

```
brand/                                Brand kit (source of truth)
├── logo/                             SVG logo variants (light / dark / mono)
│   └── png/                          PNG exports (transparent)
├── app-icon/                         App icon, maskable icon, favicon (.svg/.ico)
│   └── png/                          16–1024 px exports
├── tokens/brand-tokens.json          Colours, fonts, spacing, radius (source of truth)
├── fonts/                            Font licences + wordmark source font
├── illustrations/                    Reserved for brand illustrations (Task 2+)
├── previews/                         Brand sheet, misuse examples, app screenshots
└── scripts/
    ├── build-brand.mjs               Generates every SVG variant (+ app copies)
    ├── export-png.mjs                PNG + favicon.ico export (headless Chrome)
    └── check-contrast.mjs            WCAG contrast check of the tokens

frontend/
├── index.html                        Title, meta, favicon, manifest links
├── public/                           Fixed-URL assets
│   ├── favicon.svg, favicon.ico, apple-touch-icon.png, site.webmanifest
│   ├── icons/                        PWA icons (192, 512, maskable 512)
│   └── fonts/                        Runtime font for the PDF editor (unchanged)
└── src/
    ├── styles/tokens.css             Design tokens as CSS custom properties
    ├── styles/fonts.css              Self-hosted @font-face rules
    ├── assets/brand/                 Logos used by the app (generated copies)
    ├── assets/fonts/                 Inter + IBM Plex Sans Arabic (woff2)
    └── components/BrandLogo.jsx      The only way the app renders the logo
```

### Changing the brand

To regenerate after editing the tokens or the mark:

```bash
node brand/scripts/build-brand.mjs
node brand/scripts/export-png.mjs     # needs headless Chrome on :9333
node brand/scripts/check-contrast.mjs
```

Keep `frontend/src/styles/tokens.css` in sync with `brand-tokens.json`.
