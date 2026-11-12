// Fileaholic brand generator.
//
// Builds every logo variant from ONE geometric definition of the mark plus the
// wordmark outlined from Inter Bold, so all variants stay consistent.
//
//   node brand/scripts/build-brand.mjs
//
// Requirements: Node 20+, frontend dependencies installed (uses @pdf-lib/fontkit,
// already a frontend dependency, to outline the wordmark). No other packages.
// PNG/ICO exports are produced separately by brand/scripts/export-png.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(path.join(ROOT, 'frontend', 'package.json'));
const fontkit = require('@pdf-lib/fontkit');
const tokens = JSON.parse(fs.readFileSync(path.join(ROOT, 'brand/tokens/brand-tokens.json'), 'utf8'));
const C = tokens.color.brand;

// ---------------------------------------------------------------- the mark
// "Folio F" on a 64-unit grid. Three sheets form the F:
//   stem  - the spine that holds the file together
//   top   - a document sheet; its folded corner (accent) is cut at 45 degrees,
//           reading as both a page corner and a forward/"next" arrow
//   mid   - a shorter, lighter sheet sliding out: files in motion / transformation
const MARK = {
  stem: 'M13 16a6 6 0 0 1 6-6h6v44h-6a6 6 0 0 1-6-6z',
  top: 'M19 10h20l12 12H19z',
  fold: 'M39 10v12h12z',
  mid: 'M25 30h13a6 6 0 0 1 0 12H25z',
  topMono: 'M19 10h18v12H19z',
  foldMono: 'M39 10l12 12H39z',
  midMono: 'M19 30h19a6 6 0 0 1 0 12H19z', // overlaps the stem: no anti-aliasing seam in one colour
  bounds: { x: 13, y: 10, w: 38, h: 44 },
};

const palettes = {
  // colours for the mark on light backgrounds, dark backgrounds, and on the app tile
  light: { stem: C.primary, top: C.primary, mid: C.primaryTint, fold: C.accent },
  dark: { stem: C.primaryOnDark, top: C.primaryOnDark, mid: C.primaryTintOnDark, fold: C.accent },
  tile: { stem: '#FFFFFF', top: '#FFFFFF', mid: C.tileTint, fold: C.accent },
  monoBlack: { stem: '#000000', top: '#000000', mid: '#000000', fold: '#FFFFFF' },
  monoWhite: { stem: '#FFFFFF', top: '#FFFFFF', mid: '#FFFFFF', fold: '#000000' },
};

function markGroup(p, transform = '') {
  const t = transform ? ` transform="${transform}"` : '';
  // One-colour variants: the top sheet gets a stepped notch and the fold becomes a
  // separate inset triangle, so the folded corner still reads without colour.
  if (p === palettes.monoBlack || p === palettes.monoWhite) {
    return `<g${t} fill="${p.stem}"><path d="${MARK.stem}"/><path d="${MARK.topMono}"/>` +
      `<path d="${MARK.foldMono}"/><path d="${MARK.midMono}"/></g>`;
  }
  return `<g${t}><path d="${MARK.stem}" fill="${p.stem}"/><path d="${MARK.top}" fill="${p.top}"/>` +
    `<path d="${MARK.mid}" fill="${p.mid}"/><path d="${MARK.fold}" fill="${p.fold}"/></g>`;
}

// App tile (favicon, app icon, compact logo): rounded square + white mark.
function tileGroup(size, x = 0, y = 0, { gradient = true, id = 'fhTile' } = {}) {
  const r = size * 0.234; // 15/64 corner radius, close to platform app-icon shapes
  const s = size / 64 * 0.74;
  const ox = x + (size - MARK.bounds.w * s) / 2 - MARK.bounds.x * s;
  const oy = y + (size - MARK.bounds.h * s) / 2 - MARK.bounds.y * s;
  const fill = gradient ? `url(#${id})` : C.primary;
  const defs = gradient
    ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.tileGradientStart}"/><stop offset="1" stop-color="${C.tileGradientEnd}"/></linearGradient></defs>`
    : '';
  return defs + `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}" fill="${fill}"/>` +
    markGroup(palettes.tile, `translate(${r6(ox)} ${r6(oy)}) scale(${r6(s)})`);
}

// ---------------------------------------------------------------- wordmark
const font = fontkit.create(fs.readFileSync(path.join(ROOT, 'brand/fonts/inter-latin-700-normal.woff')));
const UPM = font.unitsPerEm;
const TRACKING = -0.025 * UPM; // tighter than default for a confident, compact wordmark
const LAYOUT_FEATURES = { liga: false, clig: false, calt: false, dlig: false };
const r6 = n => Math.round(n * 1000) / 1000;

// Returns { letters: pathData, dots: pathData, width, ascender } in font units (y down, baseline 0).
function wordmarkPaths(text = 'fileaholic') {
  const run = font.layout(text, LAYOUT_FEATURES);
  let x = 0;
  const letters = [];
  const dots = [];
  let ascender = 0;
  run.glyphs.forEach((g, i) => {
    const pos = run.positions[i];
    const bbox = g.path.bbox;
    ascender = Math.max(ascender, bbox.maxY);
    // split contours so the dots of the two "i"s can be coloured separately
    const contours = [];
    let cur = [];
    for (const c of g.path.commands) {
      if (c.command === 'moveTo' && cur.length) { contours.push(cur); cur = []; }
      cur.push(c);
    }
    if (cur.length) contours.push(cur);
    const toD = cmds => cmds.map(c => {
      const a = c.args.map((v, k) => (k % 2 === 0 ? r6(v + x + pos.xOffset) : r6(-v)));
      return { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' }[c.command] + a.join(' ');
    }).join('');
    contours.forEach(cmds => {
      const ys = cmds.flatMap(c => c.args.filter((_, k) => k % 2 === 1));
      const isDot = g.name === 'i' && ys.length && Math.min(...ys) > 1000; // contour entirely above x-height
      (isDot ? dots : letters).push(toD(cmds));
    });
    x += pos.xAdvance + TRACKING;
  });
  return { letters: letters.join(''), dots: dots.join(''), width: x - TRACKING, ascender };
}
const WM = wordmarkPaths();

// Wordmark group scaled so its ascender height equals the mark's F height (44 units),
// baseline on the mark's baseline (y = 54).
function wordmarkGroup(x, baselineY, capHeightUnits, colors) {
  const s = capHeightUnits / WM.ascender;
  return `<g transform="translate(${r6(x)} ${r6(baselineY)}) scale(${r6(s)})">` +
    `<path d="${WM.letters}" fill="${colors.text}"/><path d="${WM.dots}" fill="${colors.dots}"/></g>`;
}
const wordmarkWidth = h => WM.width * (h / WM.ascender);

const textColors = {
  light: { text: C.ink, dots: C.primary },
  dark: { text: '#FFFFFF', dots: C.primaryOnDark },
  monoBlack: { text: '#000000', dots: '#000000' },
  monoWhite: { text: '#FFFFFF', dots: '#FFFFFF' },
};

// ---------------------------------------------------------------- lockups
const svg = (w, h, body, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r6(w)} ${r6(h)}" width="${r6(w)}" height="${r6(h)}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;

const H = 44; // F height in mark units = wordmark ascender height

// ---------------------------------------------------------------- "F" + "ileaholic" lockup
// In the horizontal and compact lockups the mark IS the capital F of "Fileaholic": the
// mark is followed directly by "ileaholic", so the logo reads as one word instead of
// "F fileaholic". Typesetting rules, so the mark behaves like a real capital:
//   - the tail's cap height (Inter capHeight = 1490 units, the height of l/h) equals
//     the F's height (44 mark units), and its baseline is the F's baseline (y = 54);
//   - the F-to-i spacing is Inter's own: F right side-bearing + the wordmark tracking
//     (the i's left side-bearing is already part of the outlined glyph).
const TAIL = wordmarkPaths('ileaholic');
const F_GLYPH = font.layout('F', LAYOUT_FEATURES).glyphs[0];
const F_RSB = F_GLYPH.advanceWidth - F_GLYPH.bbox.maxX;

// top/bottom: the lockup's vertical extent in mark units (null top = just above the i dots).
function initialLockup(theme, { top = null, bottom, padLeft, padRight }) {
  const s = MARK.bounds.h / font.capHeight; // tail scale: cap height = F height
  const markRight = MARK.bounds.x + MARK.bounds.w; // the F's widest point (top sheet + fold)
  const baseline = MARK.bounds.y + MARK.bounds.h; // 54
  const tailTop = baseline - TAIL.ascender * s; // the i dots rise slightly above the F
  if (top === null) top = Math.min(MARK.bounds.y, tailTop) - 1;
  const left = MARK.bounds.x - padLeft;
  const tx = markRight + (F_RSB + TRACKING) * s;
  const w = tx + TAIL.width * s + padRight - left;
  const h = bottom - top;
  const c = textColors[theme];
  const body = `<g transform="translate(${r6(-left)} ${r6(-top)})">` + markGroup(palettes[theme]) +
    `<g transform="translate(${r6(tx)} ${baseline}) scale(${r6(s)})">` +
    `<path d="${TAIL.letters}" fill="${c.text}"/><path d="${TAIL.dots}" fill="${c.dots}"/></g></g>`;
  return svg(w, h, body, 'Fileaholic');
}

// Horizontal: default lockup, with the mark's own clear space (10 units) top and bottom.
const horizontal = theme => initialLockup(theme, { top: 0, bottom: 64, padLeft: 13, padRight: 6 });

function primaryStacked(theme) {
  const k = 1.75;
  const wmW = wordmarkWidth(H);
  const w = Math.max(wmW, 64 * k) + 16;
  const markX = (w - 64 * k) / 2;
  const markBottom = (MARK.bounds.y + MARK.bounds.h) * k; // 94.5
  const baseline = markBottom + 22 + H;
  const body = markGroup(palettes[theme], `translate(${r6(markX)} 0) scale(${k})`) + wordmarkGroup((w - wmW) / 2, baseline, H, textColors[theme]);
  return svg(w, baseline + 14, body, 'Fileaholic');
}

// Compact: the same lockup cropped tight, for 20-32 px tall slots (nav bars, toolbars).
const compact = theme => initialLockup(theme, { bottom: 55, padLeft: 1, padRight: 1 });

const iconOnly = theme => svg(64, 64, markGroup(palettes[theme]), 'Fileaholic');
const wordmarkOnly = theme => svg(wordmarkWidth(H) + 2, H + 14, wordmarkGroup(1, H + 1, H, textColors[theme]), 'Fileaholic');
const appTile = (size = 512) => svg(size, size, tileGroup(size), 'Fileaholic');
// Maskable PWA icon: full-bleed background, mark inside the 80% safe zone.
const maskable = (size = 512) => {
  const s = size / 64 * 0.56;
  const ox = (size - MARK.bounds.w * s) / 2 - MARK.bounds.x * s;
  const oy = (size - MARK.bounds.h * s) / 2 - MARK.bounds.y * s;
  return svg(size, size, `<rect width="${size}" height="${size}" fill="${C.primary}"/>` + markGroup(palettes.tile, `translate(${r6(ox)} ${r6(oy)}) scale(${r6(s)})`), 'Fileaholic');
};
// Favicon: tile without gradient (crisper at 16 px), slightly larger mark.
const favicon = () => svg(32, 32, tileGroup(32, 0, 0, { gradient: false }), 'Fileaholic');

// ---------------------------------------------------------------- write
const out = {
  'brand/logo/fileaholic-logo-primary-light.svg': primaryStacked('light'),
  'brand/logo/fileaholic-logo-primary-dark.svg': primaryStacked('dark'),
  'brand/logo/fileaholic-logo-horizontal-light.svg': horizontal('light'),
  'brand/logo/fileaholic-logo-horizontal-dark.svg': horizontal('dark'),
  'brand/logo/fileaholic-logo-horizontal-mono-black.svg': horizontal('monoBlack'),
  'brand/logo/fileaholic-logo-horizontal-mono-white.svg': horizontal('monoWhite'),
  'brand/logo/fileaholic-logo-compact-light.svg': compact('light'),
  'brand/logo/fileaholic-logo-compact-dark.svg': compact('dark'),
  'brand/logo/fileaholic-icon-light.svg': iconOnly('light'),
  'brand/logo/fileaholic-icon-dark.svg': iconOnly('dark'),
  'brand/logo/fileaholic-icon-mono-black.svg': iconOnly('monoBlack'),
  'brand/logo/fileaholic-icon-mono-white.svg': iconOnly('monoWhite'),
  'brand/logo/fileaholic-wordmark-light.svg': wordmarkOnly('light'),
  'brand/logo/fileaholic-wordmark-dark.svg': wordmarkOnly('dark'),
  'brand/app-icon/fileaholic-app-icon.svg': appTile(512),
  'brand/app-icon/fileaholic-app-icon-maskable.svg': maskable(512),
  'brand/app-icon/favicon.svg': favicon(),
  // Copies consumed by the web app (keep in sync by re-running this script)
  'frontend/public/favicon.svg': favicon(),
  'frontend/src/assets/brand/fileaholic-logo-horizontal-light.svg': horizontal('light'),
  'frontend/src/assets/brand/fileaholic-logo-horizontal-dark.svg': horizontal('dark'),
  'frontend/src/assets/brand/fileaholic-logo-compact-light.svg': compact('light'),
  'frontend/src/assets/brand/fileaholic-logo-compact-dark.svg': compact('dark'),
  'frontend/src/assets/brand/fileaholic-icon-light.svg': iconOnly('light'),
  'frontend/src/assets/brand/fileaholic-icon-dark.svg': iconOnly('dark'),
};
for (const [rel, content] of Object.entries(out)) {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  console.log(`${String(content.length).padStart(6)} B  ${rel}`);
}
