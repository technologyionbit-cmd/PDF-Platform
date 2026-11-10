// Rasterises the brand SVGs to PNG and builds favicon.ico, using headless Chrome
// (no npm packages). Run build-brand.mjs first.
//
//   1. start Chrome:  chrome --headless=new --remote-debugging-port=9333 --allow-file-access-from-files
//   2. node brand/scripts/export-png.mjs            (CHROME_DEBUG=http://127.0.0.1:9333 by default)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEBUG = process.env.CHROME_DEBUG || 'http://127.0.0.1:9333';

// [source svg, output png, width, height]  (height null = keep aspect ratio)
const jobs = [];
const logo = (name, heights) => heights.forEach(h => jobs.push([`brand/logo/${name}.svg`, `brand/logo/png/${name}-${h}h.png`, null, h]));
logo('fileaholic-logo-horizontal-light', [64, 128, 256]);
logo('fileaholic-logo-horizontal-dark', [64, 128, 256]);
logo('fileaholic-logo-primary-light', [256, 512]);
logo('fileaholic-logo-primary-dark', [256, 512]);
logo('fileaholic-logo-compact-light', [32, 64]);
logo('fileaholic-logo-compact-dark', [32, 64]);
logo('fileaholic-icon-light', [64, 256, 512]);
logo('fileaholic-icon-dark', [64, 256, 512]);
logo('fileaholic-wordmark-light', [64, 128]);
logo('fileaholic-wordmark-dark', [64, 128]);
for (const s of [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024]) jobs.push(['brand/app-icon/fileaholic-app-icon.svg', `brand/app-icon/png/fileaholic-app-icon-${s}.png`, s, s]);
for (const s of [16, 32, 48]) jobs.push(['brand/app-icon/favicon.svg', `brand/app-icon/png/favicon-${s}.png`, s, s]);
for (const s of [180, 192, 512]) jobs.push(['brand/app-icon/fileaholic-app-icon-maskable.svg', `brand/app-icon/png/fileaholic-app-icon-maskable-${s}.png`, s, s]);

const t = await (await fetch(`${DEBUG}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let id = 0;
const pend = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable');
await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

for (const [src, out, w, h] of jobs) {
  const svgText = fs.readFileSync(path.join(ROOT, src), 'utf8');
  const vb = svgText.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const width = w ?? Math.round(h * (+vb[1] / +vb[2]));
  await send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 1, mobile: false });
  const html = `<html><body style="margin:0;background:transparent"><img src="${pathToFileURL(path.join(ROOT, src)).href}" width="${width}" height="${h}" style="display:block"></body></html>`;
  const tmp = path.join(ROOT, 'brand', '.render.html');
  fs.writeFileSync(tmp, html);
  await send('Page.navigate', { url: pathToFileURL(tmp).href });
  await new Promise(r => setTimeout(r, 350));
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height: h, scale: 1 } });
  fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, out), Buffer.from(shot.result.data, 'base64'));
  console.log(`${width}x${h}  ${out}`);
}
fs.rmSync(path.join(ROOT, 'brand', '.render.html'), { force: true });
ws.close();

// favicon.ico with embedded PNG images (supported by all current browsers and Windows)
function ico(pngPaths) {
  const imgs = pngPaths.map(p => fs.readFileSync(path.join(ROOT, p)));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(imgs.length, 4);
  let offset = 6 + 16 * imgs.length;
  const dir = imgs.map(buf => {
    const e = Buffer.alloc(16);
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    e.writeUInt8(w >= 256 ? 0 : w, 0); e.writeUInt8(h >= 256 ? 0 : h, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(buf.length, 8); e.writeUInt32LE(offset, 12);
    offset += buf.length;
    return e;
  });
  return Buffer.concat([header, ...dir, ...imgs]);
}
const icoBuf = ico(['brand/app-icon/png/favicon-16.png', 'brand/app-icon/png/favicon-32.png', 'brand/app-icon/png/favicon-48.png']);
fs.writeFileSync(path.join(ROOT, 'brand/app-icon/favicon.ico'), icoBuf);

// Copies served by the web app (fixed public URLs)
const copies = {
  'brand/app-icon/favicon.ico': 'frontend/public/favicon.ico',
  'brand/app-icon/png/fileaholic-app-icon-maskable-180.png': 'frontend/public/apple-touch-icon.png',
  'brand/app-icon/png/fileaholic-app-icon-192.png': 'frontend/public/icons/icon-192.png',
  'brand/app-icon/png/fileaholic-app-icon-512.png': 'frontend/public/icons/icon-512.png',
  'brand/app-icon/png/fileaholic-app-icon-maskable-512.png': 'frontend/public/icons/icon-maskable-512.png',
};
for (const [from, to] of Object.entries(copies)) {
  fs.mkdirSync(path.dirname(path.join(ROOT, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(ROOT, to));
  console.log(`copy ${from} -> ${to}`);
}
