# Fileaholic – frontend

React 19 + Vite single-page app for Fileaholic. Setup, configuration and the
API proxy are documented in the repository's [SETUP.md](../SETUP.md).

```bash
npm ci
npm run dev     # http://localhost:5173 (proxies /api to the PHP backend)
npm run build   # production build in dist/
npm run lint
```

## Brand

- Design tokens (colours, fonts, spacing): `src/styles/tokens.css`
- Brand fonts (self-hosted): `src/styles/fonts.css`, files in `src/assets/fonts/`
- Logos used by the app: `src/assets/brand/`, rendered with `src/components/BrandLogo.jsx`
- Favicons, app icons and web manifest: `public/`

All of these are generated from or documented in the brand kit in `/brand`.
See [BRAND_GUIDELINES.md](../BRAND_GUIDELINES.md). Do not hardcode brand colours;
use the `--fh-*` tokens.
