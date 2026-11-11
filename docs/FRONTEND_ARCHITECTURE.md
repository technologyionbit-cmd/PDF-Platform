# Frontend Architecture (Task 2)

React 19 + Vite. No router or UI library dependency was added.

## Layout

```
frontend/src/
  main.jsx                 global CSS + <App />
  App.jsx                  providers, route table, lazy pages, route guards
  config.js                API base URL + apiFetch (cookie session) – unchanged
  firebase.js              optional Google sign-in – unchanged
  config/
    tools.js               TOOL REGISTRY – single source of truth for all 31 tools
    fileTypes.js           accepted input kinds (pdf, image, png, word, excel, powerpoint)
  lib/router.jsx           History-API router: RouterProvider, Link, NavLink, matchPath, safeNextPath
  i18n/                    I18nProvider + t() (index.jsx), server-message catalogue (messages.js), tool text (tools.js), locales/{en,ar,fr,es}.js
  context/                 AuthContext (me.php session), ThemeContext (light/dark/system)
  services/
    api.js                 getJson / postJson / postForm / uploadForm (XHR upload progress)
    download.js            authenticated downloads, Content-Disposition file names
    pdf.js                 lazy pdf.js: page count, thumbnails, metadata (browser only)
    pendingFiles.js        keeps selected files in memory across the login redirect
  hooks/                   useApi, usePdf, useObjectUrl, useDismiss, useDocumentTitle
  layouts/                 SiteLayout (header/main/footer, skip link, focus on navigation), AppLayout (dashboard/admin sidebar)
  components/
    common/                Icon set, ui.jsx (Alert, Modal, ConfirmDialog, Breadcrumbs, Pagination, Field, Segmented…)
    navigation/            Header (mega menu, user menu, mobile drawer), Footer, Controls (theme menu, language menu/select)
    illustrations/         primitives, ToolArt (31), HeroArt, SpotArt
    tools/                 ToolCard, ToolGallery, ToolOptions (per-tool settings), PageThumb
    upload/                UploadZone, FileList
    processing/            ProcessingPanel
    results/               ResultPanel, ErrorPanel, SearchResults
    auth/                  Login, Register (+ verification), ForgotPassword, PasswordField
    editors/               PdfEditor, EditPdfText (legacy logic, restyled; lazy-loaded)
  pages/                   Home, Tools (ToolsPage, ToolPage), Auth, Dashboard, Admin, NotFound
  styles/                  tokens.css, fonts.css (brand) + base, components, layout, illustrations, cards, home, tool, dashboard, auth
```

## Routes

| Path | Page | Access |
|---|---|---|
| `/` | Home | public |
| `/tools`, `/tools?category=<id>` | All tools | public |
| `/tools/<tool-id>` | Tool page (31) | public to view; processing needs an account (the backend requires a session) |
| `/login?next=`, `/register`, `/verify-email?email=`, `/forgot-password` | Auth | `/login` and `/register` redirect signed-in users |
| `/dashboard`, `/dashboard/files`, `/dashboard/history`, `/dashboard/notifications`, `/dashboard/profile` | Dashboard | signed in |
| `/admin`, `/admin/users`, `/admin/audit-logs`, `/admin/notifications` | Admin | role `admin` (403 page otherwise); every admin API call is still authorised by the backend |
| anything else | 404 | – |

Production servers need an `index.html` fallback (see SETUP.md, "SPA routing").

## Tool registry

Each entry in `config/tools.js` defines: route id, backend job slug, name, card
text, description, category, endpoint, engine (`standard`, `ghostscript`,
`convertapi`, `browser`), mode (`process`, `search`, `editor`, `text-editor`),
file inputs (form field, kind, multiple, min, reorder), settings panel, defaults,
`validate()` and `append()` (form fields). The home gallery, mega menu, mobile
menu, footer, tool pages and dashboard history all read from it.

To add a tool: add the backend endpoint, add a registry entry, add its
illustration to `ToolArt.jsx`, and (if it has settings) a panel in `ToolOptions.jsx`.

## Tool page flow

`edit` (upload + settings) → `processing` (real upload %, then indeterminate) →
`done` (file name, type and size from the authenticated download; Download,
Process another, Change settings) or `error` (server message; tools that need
Ghostscript or ConvertAPI show an explicit "unavailable on this server" state).

## Performance

- Every page except Home is a lazy chunk; PdfEditor (fabric, pdf-lib, pdf.js) and
  EditPdfText load only when the editor opens; pdf.js for thumbnails loads only on
  tool pages that show a PDF.
- Entry bundle 237 kB (72 kB gzip), down from 2.1 MB.
- Illustrations are inline SVG components: no image requests.
- Fonts are self-hosted with `unicode-range` and `font-display: swap`.

## Theming

`<html data-theme="light|dark">` switches the brand tokens. The preference
(`fh-theme` in localStorage: light, dark or system) is applied by an inline
script in `index.html` before first paint, then managed by `ThemeContext`.
Components use tokens only; never hard-code colours.

## Internationalisation (Task 3)

Languages: English (`en`, default), Arabic (`ar`, RTL), French (`fr`), Spanish
(`es`). No i18n library is used; `src/i18n/index.jsx` is about 150 lines.

**Runtime**

- `I18nProvider` (in `App.jsx`) exposes `useI18n()`, `useT()` and `useTm()`.
  `t('key', { name })` interpolates `{placeholders}`. Plural values are objects
  (`{ zero, one, two, few, many, other }`) chosen with `Intl.PluralRules` (Arabic uses
  all six forms) from `vars.count`.
- English is bundled. The other locales are lazy chunks, loaded the first time the
  language is selected.
- A missing key falls back to English and is recorded in `window.__fhMissingKeys`
  (used by the QA suites).
- The choice is stored per browser in `localStorage['fh-lang']`. On the first visit
  the first supported browser language is used, otherwise English.
- The inline script in `index.html` sets `<html lang dir>` before first paint. The
  provider waits for the locale chunk instead of flashing English.
- Selectors: the header `LanguageMenu`, plus `LanguageSelect` in the mobile menu and
  on Account settings. Each language is named in its own language, with `lang=`.
- Switching language does not remount the routes, so selected files, file order,
  options and the session are kept.

**Where text lives**

- `locales/en.js`: every UI string. Tool and category text is generated from
  `config/tools.js`, so the registry stays the single source of truth.
- `locales/{ar,fr,es}.js`: the same keys. The `TOOLS`/`CATS` tables hold the
  per-tool name, short text, description, action, processing label, output and
  search keywords.
- `i18n/tools.js`: `toolText()`, `categoryText()` and `searchToolsI18n()`. Search
  matches the active language and English.
- `i18n/messages.js`: `tm(message)` translates English text that comes from the
  backend, stored notifications or registry validation. Locales hold
  `'msg:<English template>'` entries. `{n}` and `{v}` match any text, `{tool}` maps an
  English or database tool name to the translated name, and `{detail}` is translated
  recursively. The backend API stays English-only and unchanged.
- `utils/format.js`: dates, relative times and file sizes via `Intl`. Arabic uses
  `ar-u-nu-latn` (Western digits).

**Adding a string or a language**

1. Add the key to `en.js`, then to every other locale. The parity check compares
   keys, plural forms and `{placeholders}`. It must report 0 missing.
2. For a new backend message, add a `msg:` entry to `ar`, `fr` and `es`. Unknown
   messages are shown in English, marked `lang="en" dir="ltr"`.
3. For a new language: add it to `LANGUAGES` and `LOADERS` in `i18n/index.jsx` and
   to the `langs` list in `index.html`, then create `locales/<code>.js`.

**RTL rules**

- Layout uses logical CSS properties (`margin-inline-start`, `inset-inline-end`,
  `text-align: start`…), so `dir="rtl"` mirrors it without overrides.
- Directional icons (`arrow-*`, `chevron-*`, log-in/out, send, external-link) get
  `.icon-dir` and are mirrored with `scaleX(-1)` in RTL.
- Not mirrored on purpose:
  - illustrations, which contain Latin "PDF/DOC" labels;
  - physical page positions (signature and page-number placement), pinned to
    `dir="ltr"`;
  - emails, passwords, codes and page lists, which are entered as `dir="ltr"`.
- Arabic uses IBM Plex Sans Arabic (self-hosted, `unicode-range`). Letter-spacing
  and uppercase transforms are disabled for `:lang(ar)`, and heading line-height is
  increased.

**Known limitations**

- Rare backend messages that are not in the `msg:` catalogue are shown in English.
- Notification text written by an administrator is shown as written.
- The static `<meta name="description">` and Open Graph tags in `index.html` are
  English. The SPA has no server-side rendering, so crawlers see English.
- Email templates sent by the backend are English (backend unchanged in Task 3).

## Server capabilities, limits and error codes (Task 4)

- `services/capabilities.js` loads `api/capabilities.php` once per page load
  (`useCapabilities()`). Tools whose engine is missing (`engineState() ===
  'missing'`) get a "Needs setup" badge on their card and a notice on their
  page, and the action button is disabled, so nothing is uploaded. The server
  enforces the same rule (`engine_unavailable` / `engine_not_configured`).
- Per-file upload limits come from the same response (`uploadLimit()`); files
  over the limit are refused on selection with `upload.tooLarge`. The server
  check stays authoritative.
- API errors: use `te(err)` from `useI18n()` (not `tm(err.message)`). It takes
  an `Error` with `.data`, a response body, or `{ message, code, params }`.
  English shows the server's message; other languages use a catalogued
  translation of the message, else `errc.<error_code>` with `error_params`.
  Errors thrown from fetch helpers must carry the body:
  `throw Object.assign(new Error(data.message), { data })`.
- My Files shows storage used / quota, the retention rule, the expiry of each
  result and a Keep / Don't keep toggle (`api/file_keep.php`). Results show a
  retention note (`result.retention`).
