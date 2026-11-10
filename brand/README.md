# Fileaholic brand kit

Official logos, icons, colour tokens and font licences. Usage rules:
[BRAND_GUIDELINES.md](../BRAND_GUIDELINES.md). Visual overview:
[previews/brand-sheet.png](previews/brand-sheet.png).

Regenerate everything after a change:

```bash
node brand/scripts/build-brand.mjs      # SVG variants (+ copies used by the web app)
node brand/scripts/export-png.mjs       # PNG + favicon.ico (headless Chrome with --remote-debugging-port=9333)
node brand/scripts/check-contrast.mjs   # WCAG check of brand/tokens/brand-tokens.json
```
