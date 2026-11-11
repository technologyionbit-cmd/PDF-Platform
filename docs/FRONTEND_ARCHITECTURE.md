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
    navigation/            Header (mega menu, user menu, mobile drawer), Footer, Controls (theme menu, language placeholder)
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
