/**
 * In-browser engine (Task 6) for tools whose server engine (Ghostscript) is not installed.
 * Built only on libraries the app already ships: pdf.js (Apache-2.0) for rendering and text,
 * pdf-lib (MIT) for writing PDFs. The file never leaves the device; nothing is stored on the
 * server, so these results do not appear in My Files or History.
 *
 * Every operation resolves to { file: { blob, filename, type, size }, message } or, for search,
 * { search: <same shape as api/search_pdf.php> }. Errors carry a stable `code` matching the
 * server's error codes, so they are translated the same way.
 */
import { acquirePdf, pdfOp } from './pdf';
import { makeZip } from '../utils/zip';

export class BrowserToolError extends Error {
  constructor(code, params = {}, message = code) {
    super(message);
    this.code = code;
    this.params = params;
  }
}

const MAX_PAGES = 500; // same limit as the server tools
const IMAGE_DPI = 150;
const BLANK_DPI = 120; // same as api/remove_blank_pages.php
const MAX_PIXELS = 24_000_000; // per rendered page; keeps memory bounded on huge pages

function baseName(file) {
  const n = String(file?.name || 'document').replace(/\.[^.]+$/, '').trim();
  return n || 'document';
}

async function openDoc(file) {
  const handle = acquirePdf(file);
  try {
    const doc = await handle.doc;
    if (doc.numPages > MAX_PAGES) throw new BrowserToolError('pdf_page_limit', { max: MAX_PAGES });
    if (doc.numPages < 1) throw new BrowserToolError('pdf_no_pages');
    return { doc, handle };
  } catch (err) {
    handle.release();
    if (err instanceof BrowserToolError) throw err;
    if (err?.name === 'PasswordException') throw new BrowserToolError('pdf_encrypted');
    throw new BrowserToolError('pdf_damaged');
  }
}

function checkAbort(signal) {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
}

async function renderPage(doc, handle, n, dpi) {
  const page = await pdfOp(doc.getPage(n), 'page');
  try {
    let scale = dpi / 72;
    let viewport = page.getViewport({ scale });
    if (viewport.width * viewport.height > MAX_PIXELS) {
      scale *= Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height));
      viewport = page.getViewport({ scale });
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pdfOp(handle.track(page.render({ canvasContext: ctx, viewport, background: 'rgb(255,255,255)' })).promise, 'render');
    return canvas;
  } finally {
    page.cleanup();
  }
}

const canvasBlob = (canvas, type, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new BrowserToolError('processing_failed'))), type, quality);
});

const fileResult = (blob, filename) => ({ blob, filename, type: blob.type, size: blob.size });

/** PDF -> JPG / PNG: one image per page (a single image for 1 page, otherwise a ZIP). */
export async function pdfToImages(file, { format = 'jpg', signal, onProgress } = {}) {
  const { doc, handle } = await openDoc(file);
  const type = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  const base = baseName(file);
  try {
    const entries = [];
    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(signal);
      const canvas = await renderPage(doc, handle, n, IMAGE_DPI);
      const blob = await canvasBlob(canvas, type, 0.92);
      canvas.width = 0; canvas.height = 0; // release the bitmap now
      entries.push({ name: `${base}_page_${n}.${ext}`, data: new Uint8Array(await blob.arrayBuffer()), blob });
      onProgress?.(n, doc.numPages);
    }
    if (entries.length === 1) return { file: fileResult(entries[0].blob, entries[0].name), count: 1 };
    const zip = makeZip(entries.map(({ name, data }) => ({ name, data })));
    return { file: fileResult(zip, `${base}_${ext}.zip`), count: entries.length };
  } finally {
    handle.release();
  }
}

async function pageText(doc, n) {
  const page = await pdfOp(doc.getPage(n), 'page');
  try {
    const content = await pdfOp(page.getTextContent(), 'text');
    return content.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join('');
  } finally {
    page.cleanup();
  }
}

/** PDF -> plain UTF-8 text, pages separated by a form feed (the pdftotext convention). */
export async function pdfToText(file, { signal, onProgress } = {}) {
  const { doc, handle } = await openDoc(file);
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(signal);
      pages.push((await pageText(doc, n)).replace(/[ \t]+\n/g, '\n').trimEnd());
      onProgress?.(n, doc.numPages);
    }
    const text = pages.join('\n\f\n') + '\n';
    if (!text.replace(/[\s\f]/g, '')) throw new BrowserToolError('no_text', {}, 'No selectable text was found in this PDF.');
    return { file: fileResult(new Blob(['﻿', text], { type: 'text/plain;charset=utf-8' }), `${baseName(file)}.txt`) };
  } finally {
    handle.release();
  }
}

const norm = (s) => String(s ?? '')
  .normalize('NFKC')
  .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
  .replace(/\s+/g, ' ')
  .toLocaleLowerCase();

/** Case-insensitive search of the text layer; same response shape as api/search_pdf.php. */
export async function searchPdf(file, term, { signal, onProgress } = {}) {
  const needle = norm(String(term || '').trim());
  if (!needle || needle.length > 200) throw new BrowserToolError('search_term_invalid');
  const { doc, handle } = await openDoc(file);
  try {
    const pageMatches = [];
    let total = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(signal);
      const hay = norm(await pageText(doc, n));
      let count = 0;
      for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) count++;
      if (count) { pageMatches.push({ page: n, matches: count }); total += count; }
      onProgress?.(n, doc.numPages);
    }
    return {
      search: {
        success: true,
        search_term: String(term).trim(),
        total_pages: doc.numPages,
        total_matches: total,
        pages: pageMatches.map((p) => p.page),
        page_matches: pageMatches,
        engine: 'browser',
      },
    };
  } finally {
    handle.release();
  }
}

/** True when every pixel inside a 1-pixel edge is pure white (rule of the server tool). */
function isBlankCanvas(canvas) {
  const { width: w, height: h } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) < 255) return false;
    }
  }
  return true;
}

/** Remove visually blank pages (rendered at 120 dpi, any non-white pixel keeps the page). */
export async function removeBlankPages(file, { signal, onProgress } = {}) {
  const { doc, handle } = await openDoc(file);
  const blank = [];
  let total;
  try {
    total = doc.numPages;
    for (let n = 1; n <= total; n++) {
      checkAbort(signal);
      const canvas = await renderPage(doc, handle, n, BLANK_DPI);
      if (isBlankCanvas(canvas)) blank.push(n);
      canvas.width = 0; canvas.height = 0;
      onProgress?.(n, total);
    }
  } finally {
    handle.release();
  }
  if (blank.length === 0) throw new BrowserToolError('no_blank_pages');
  if (blank.length === total) throw new BrowserToolError('all_pages_blank');
  const { PDFDocument } = await import('pdf-lib');
  let pdf;
  try {
    pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  } catch {
    throw new BrowserToolError('pdf_damaged');
  }
  for (const n of [...blank].reverse()) pdf.removePage(n - 1);
  const bytes = await pdf.save({ useObjectStreams: true });
  return {
    file: fileResult(new Blob([bytes], { type: 'application/pdf' }), `${baseName(file)}_no_blank.pdf`),
    removed: blank.length,
    kept: total - blank.length,
  };
}

/** Dispatch by the registry's `browserFallback` key. */
export function runBrowserTool(tool, { file, options, signal, onProgress }) {
  switch (tool.browserFallback) {
    case 'pdf-to-jpg': return pdfToImages(file, { format: 'jpg', signal, onProgress });
    case 'pdf-to-png': return pdfToImages(file, { format: 'png', signal, onProgress });
    case 'pdf-to-text': return pdfToText(file, { signal, onProgress });
    case 'search': return searchPdf(file, options.term, { signal, onProgress });
    case 'remove-blank': return removeBlankPages(file, { signal, onProgress });
    default: throw new BrowserToolError('engine_unavailable');
  }
}
