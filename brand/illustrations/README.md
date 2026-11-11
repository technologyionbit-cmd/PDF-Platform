# Illustrations

Fileaholic illustrations are code, not image files: React SVG components in
`frontend/src/components/illustrations/` (Task 2).

| File | Contents |
|---|---|
| `primitives.jsx` | Building blocks: `Sheet` (document with the brand's 45° folded corner; content: text, table, slide, image, blank), `Badge` (PDF/DOC/XLS/PPT/JPG/PNG/TXT), `Arrow`, `Marker` (plus, minus, cross, check) |
| `ToolArt.jsx` | One illustration per tool (31), keyed by the registry id in `config/tools.js` |
| `HeroArt.jsx` | Home page hero |
| `SpotArt.jsx` | Empty states, errors, 404/403 |

## Rules

- Palette tokens only (Indigo, Ink, Mint, neutrals). Colours are CSS classes in
  `frontend/src/styles/illustrations.css` (`.a-paper`, `.a-primary`, `.a-mint`…),
  so every illustration follows the light and dark themes automatically.
- The **Flow Mint fold marks the result** document; input documents keep a
  neutral fold. This is the "transformation" moment of the logo.
- Formats are told apart by content and badge, not by new colours: text lines
  (Word/TXT), grid (Excel), slide with bars (PowerPoint), landscape (images).
- 120 × 90 viewBox for tool art, flat shapes, rounded corners of 3 units, 1.2 px edges.
- Motion is CSS-only (`.art-in`, `.art-out`, `.a-arrow`…), triggered on card hover
  or while processing, and switched off under `prefers-reduced-motion`.
- Never put a CSS `transform` on an element that also has an SVG `transform`
  attribute; wrap it in a `<g>` (`Sheet` already does this).
- No stock photos and no external image URLs.

To add a tool: add it to `config/tools.js`, then add an entry with the same id to
`ART` in `ToolArt.jsx`.
