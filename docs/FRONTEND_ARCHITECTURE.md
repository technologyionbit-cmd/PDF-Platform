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
- One pdf.js worker file in the build (the Edit PDF editor's private `?worker` copy, 1.15 MB,
  was removed in Task 4 Phase 3).

### pdf.js lifecycle (Task 4 Phase 3)

All pdf.js work goes through `services/pdf.js` (thumbnails, page counts, metadata and both
editors). Before Phase 3 every inspected PDF started its own worker thread that was never
released (10 PDFs on Merge = 10 threads, still alive after leaving the page).

| Rule | How |
|---|---|
| One worker for the whole app | A shared `PDFWorker`, created on first use and passed to every `getDocument()`. |
| Documents are reference-counted | `acquirePdf(file)` returns `{ doc, track(renderTask), release() }`. Thumbnails, page counts and the editors hold a handle only while they use the document. React StrictMode's double mount is safe: every acquire has exactly one release (extra calls are ignored). |
| Order of teardown | With no handles left, a document stays open 10 s (a page grid does not re-parse the file per thumbnail). Then its tracked render tasks are cancelled and awaited, then `destroy()` runs. |
| Worker shutdown | Only after every document is destroyed and nothing is rendering, queued or opening for 30 s. It is created again on the next use. The worker is never destroyed while a document or render uses it. |
| Crash / hang | Opening has a 45 s limit, page operations 20 s. On a timeout the worker and the documents on it are discarded (they cannot be used any more) and the operation is retried once on a fresh worker. |
| Thumbnails | At most 2 render at the same time. Each is a JPEG Blob shown through an object URL that the hook revokes on unmount or change. Queued or running renders are aborted on unmount. The canvas backing store is released (width/height 0) right after encoding. Page counts / metadata are cached per File. |
| Editors | `PdfEditor` and `EditPdfText` use the shared worker, cancel their render task and release the document on unmount or file change. `PdfEditor` reads the file bytes again at export instead of keeping a second copy, and revokes its exported object URL. `EditPdfText` uses `willReadFrequently` for its many pixel reads. |
| Diagnostics | Development builds only: `window.__fhPdfStats` (workers created/destroyed, open documents, active renders) and `window.__fhPdf` (`crashWorker()`, `setTimeouts()`) for the QA suites. Not present in production builds. |

### Paged History and My Files (Task 4 Phase 3)

The Dashboard no longer downloads every row. History and My Files request 20 rows per page
(`?page=N` is kept in the URL). Search, the status/type filters, sorting, the counts, the
file-type list and the "expiring soon" warning are computed by the server over **all** rows.
The Overview uses the server counts and the 5 newest rows of each list.

- History search in another language: the browser sends the tools whose translated name
  matches (`tools=slug,…`); the server also matches file names, operation labels and the
  English tool names. Translated searches therefore cover the whole history.
- Changing search, filter or sort returns to page 1. After Delete/Keep the page is reloaded;
  if it no longer exists (last row of the last page deleted) the previous page is shown.
- API details: `docs/API_ERRORS.md` → "Paged lists".

## Theming

`<html data-theme="light|dark">` switches the brand tokens. The preference
(`fh-theme` in localStorage: light, dark or system) is applied by a small
script loaded by `index.html` before first paint (`public/boot.js`), then managed by `ThemeContext`.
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
- `public/boot.js` (a blocking script in `index.html`; a separate file since Task 4 Phase 4 so the
  Content-Security-Policy needs no inline-script exception) sets `<html lang dir>` before first paint. The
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
   to the `langs` list in `public/boot.js`, then create `locales/<code>.js`.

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

**Language preference on the account (Task 4 Phase 2): account first**

The account's saved language (`users.preferred_language`: `en`, `ar`, `fr`, `es` or
NULL) wins over the device. Rules, in `i18n/index.jsx` and `context/AuthContext.jsx`:

| Situation | Result |
|---|---|
| Login (password or Google) and the account has a saved language | The interface switches to it. The device choice never overwrites the account. `fh-lang` on this device is updated so the next visit starts in it. |
| Login and the account has no saved language (NULL, e.g. every pre-Phase-2 account) | The device choice, else the browser language, else English. Nothing is written to the account. |
| The user picks a language while logged in (header menu, mobile menu, Account settings) | Applied at once, stored on the device, and `POST /api/user_preferences.php` saves it on the account. |
| That save fails (offline, server error, rate limit) | The interface keeps the new language on this device. A warning ("…could not be saved to your account") with **Retry** and **Dismiss** is shown under the header (`role="status"`). Nothing reports it as saved. On the next session restore the account language applies again. |
| Another device / browser | Login restores the account language. |
| Reload with a live session | `/me.php` returns the account language. Returning signed-in visitors (non-secret `fh-session-hint` in localStorage) get no first paint until the session and the language chunk are ready, at most 3 s, so the old device language never flashes. Anonymous visitors are not delayed. |
| Logout | The interface keeps its current language on this device. |
| Sign-up | The page language is sent with `register.php` (and with `login_firebase.php`, used only when that Google sign-in creates the account) and saved as the account language. |

- `setLanguage(code)` is an explicit choice (device + account). `applyAccountLanguage(code)`
  applies the account value (device only, never saved back). It runs once per signed-in
  user, so a later `/me.php` refresh cannot undo a choice whose save is still in flight.
- `saveState` (`idle | saving | saved | failed`) reflects the server's answer. Only
  the latest choice counts when several saves overlap.
- Verification, resend and reset requests also send `language`. The server uses it for
  the e-mail only when the account has no saved language (see `docs/INTEGRATIONS.md` §4).

**Page metadata**

`hooks/useDocumentTitle.js` (`useDocumentTitle(title, description)`) sets, in the active
language, `document.title`, `<meta name="description">`, `og:title`, `og:description`,
`og:locale` (`en_US`, `ar_AR`, `fr_FR`, `es_ES`), `twitter:title` and
`twitter:description`. Every route passes a description (`meta.description`,
`meta.desc.*`, and each tool's own translated description).

**Known limitations**

- Rare backend messages that are not in the `msg:` catalogue are shown in English.
- Notification text written by an administrator is shown as written.
- **Localised link previews are not guaranteed.** The metadata above is updated by
  JavaScript after the page loads. Search-engine crawlers that run JavaScript may see
  it. Most link-preview bots (social networks, chat apps) read only the static HTML, so
  they show the English fallback tags kept in `index.html`. Guaranteed localised
  previews need pre-rendering or per-language URLs (not part of this task).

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
