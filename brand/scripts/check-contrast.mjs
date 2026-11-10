// Verifies WCAG 2.1 contrast of the Fileaholic token pairs that carry text or UI boundaries.
//   node brand/scripts/check-contrast.mjs        (exit code 1 if any required pair fails)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'brand/tokens/brand-tokens.json'), 'utf8')).color;
const lum = h => { const c = h.replace('#', '').match(/../g).map(x => parseInt(x, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// [foreground, background, minimum]: 4.5 = normal text (AA), 3 = large text / UI components (AA)
const pairs = [
  ['text', 'bg', 4.5], ['text', 'bgSecondary', 4.5], ['text', 'surface', 4.5], ['text', 'surfaceSunken', 4.5],
  ['textSecondary', 'bg', 4.5], ['textSecondary', 'bgSecondary', 4.5], ['textSecondary', 'surface', 4.5],
  ['textTertiary', 'bg', 4.5], ['textTertiary', 'bgSecondary', 4.5], ['textTertiary', 'surface', 4.5],
  ['primary', 'bg', 4.5], ['primary', 'bgSecondary', 4.5], ['primary', 'surface', 4.5], ['primary', 'primarySubtle', 4.5],
  ['primaryHover', 'bg', 4.5], ['textOnPrimary', 'primary', 4.5], ['textOnPrimary', 'primaryHover', 4.5],
  ['accent', 'bg', 4.5], ['success', 'bg', 4.5], ['success', 'successSubtle', 4.5], ['warning', 'bg', 4.5], ['warning', 'warningSubtle', 4.5],
  ['error', 'bg', 4.5], ['error', 'errorSubtle', 4.5], ['error', 'surface', 4.5],
  ['borderStrong', 'bg', 3], ['borderStrong', 'surface', 3], ['focusRing', 'bg', 3],
];
let failed = 0;
for (const theme of ['light', 'dark']) {
  console.log(`\n${theme.toUpperCase()}`);
  for (const [f, b, min] of pairs) {
    const r = ratio(T[theme][f], T[theme][b]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${f.padEnd(14)} on ${b.padEnd(14)} ${T[theme][f]} / ${T[theme][b]}  ${r.toFixed(2)}:1 (min ${min})`);
  }
}
console.log(failed ? `\n${failed} pair(s) below WCAG AA` : '\nAll pairs meet WCAG 2.1 AA');
process.exit(failed ? 1 : 0);
