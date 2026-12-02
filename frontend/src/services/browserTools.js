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

const MAX_PAGES = 500;
const IMAGE_DPI = 150;
const BLANK_DPI = 120;
const MAX_PIXELS = 24_000_000;

function baseName(file) {
  const n = String(file?.name || 'document').replace(/\.[^.]+$/, '').trim();
  return n || 'document';
}

async function openDoc(file) {
  const handle = acquirePdf(file);
  try {
    const doc = await handle.doc;
    if (doc.numPages > MAX_PAGES) {
      throw new BrowserToolError('pdf_page_limit', { max: MAX_PAGES });
    }
    if (doc.numPages < 1) {
      throw new BrowserToolError('pdf_no_pages');
    }
    return { doc, handle };
  } catch (err) {
    handle.release();
    if (err instanceof BrowserToolError) throw err;
    if (err?.name === 'PasswordException') {
      throw new BrowserToolError('pdf_encrypted');
    }
    throw new BrowserToolError('pdf_damaged');
  }
}

function checkAbort(signal) {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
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

    await pdfOp(
      handle.track(
        page.render({
          canvasContext: ctx,
          viewport,
          background: 'rgb(255,255,255)',
        }),
      ).promise,
      'render',
    );

    return canvas;
  } finally {
    page.cleanup();
  }
}

const canvasBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (
        blob
          ? resolve(blob)
          : reject(new BrowserToolError('processing_failed'))
      ),
      type,
      quality,
    );
  });

const fileResult = (blob, filename) => ({
  blob,
  filename,
  type: blob.type,
  size: blob.size,
});

/** PDF -> JPG / PNG: one image per page. */
export async function pdfToImages(
  file,
  { format = 'jpg', signal, onProgress } = {},
) {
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

      canvas.width = 0;
      canvas.height = 0;

      entries.push({
        name: `${base}_page_${n}.${ext}`,
        data: new Uint8Array(await blob.arrayBuffer()),
        blob,
      });

      onProgress?.(n, doc.numPages);
    }

    if (entries.length === 1) {
      return {
        file: fileResult(entries[0].blob, entries[0].name),
        count: 1,
      };
    }

    const zip = makeZip(
      entries.map(({ name, data }) => ({ name, data })),
    );

    return {
      file: fileResult(zip, `${base}_${ext}.zip`),
      count: entries.length,
    };
  } finally {
    handle.release();
  }
}

async function pageText(doc, n) {
  const page = await pdfOp(doc.getPage(n), 'page');
  try {
    const content = await pdfOp(page.getTextContent(), 'text');
    return content.items
      .map((item) => (item.str || '') + (item.hasEOL ? '\n' : ''))
      .join('');
  } finally {
    page.cleanup();
  }
}

/** PDF -> plain UTF-8 text. */
export async function pdfToText(file, { signal, onProgress } = {}) {
  const { doc, handle } = await openDoc(file);

  try {
    const pages = [];

    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(signal);

      pages.push(
        (await pageText(doc, n))
          .replace(/[ \t]+\n/g, '\n')
          .trimEnd(),
      );

      onProgress?.(n, doc.numPages);
    }

    const text = pages.join('\n\f\n') + '\n';

    if (!text.replace(/[\s\f]/g, '')) {
      throw new BrowserToolError(
        'no_text',
        {},
        'No selectable text was found in this PDF.',
      );
    }

    return {
      file: fileResult(
        new Blob(['\ufeff', text], {
          type: 'text/plain;charset=utf-8',
        }),
        `${baseName(file)}.txt`,
      ),
    };
  } finally {
    handle.release();
  }
}

/**
 * Normalize text while preserving the original text-item offsets.
 * Each normalized character points to its source item and character range.
 */
function normalizeTextWithPositions(items) {
  let normalized = '';
  const positions = [];

  const addCharacter = (character, itemIndex, start, end) => {
    const output = character
      .normalize('NFKC')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآا]/g, 'ا')
      .replace(/[ىي]/g, 'ي')
      .replace(/[ةه]/g, 'ه')
      .toLocaleLowerCase();

    for (const part of output) {
      if (/\s/.test(part)) {
        if (!normalized || normalized.endsWith(' ')) continue;

        normalized += ' ';
        positions.push({ itemIndex, start, end });
        continue;
      }

      normalized += part;

      for (let i = 0; i < part.length; i++) {
        positions.push({ itemIndex, start, end });
      }
    }
  };

  items.forEach((item, itemIndex) => {
    const source = String(item.str || '');

    for (let offset = 0; offset < source.length;) {
      const codePoint = source.codePointAt(offset);
      const character = String.fromCodePoint(codePoint);
      const start = offset;
      const end = offset + character.length;

      addCharacter(character, itemIndex, start, end);
      offset = end;
    }

    if (item.hasEOL) {
      addCharacter('\n', itemIndex, source.length, source.length);
    }
  });

  // Remove leading/trailing spaces and keep the position map aligned.
  let start = 0;
  let end = normalized.length;

  while (start < end && normalized[start] === ' ') start++;
  while (end > start && normalized[end - 1] === ' ') end--;

  return {
    normalized: normalized.slice(start, end),
    positions: positions.slice(start, end),
  };
}

/**
 * Convert normalized match offsets into source text-item ranges.
 * Adjacent characters from the same item are merged into one range.
 */
function getMatchRanges(positions, start, length) {
  const ranges = [];

  for (let i = start; i < start + length; i++) {
    const position = positions[i];
    if (!position) continue;

    // Whitespace used to join separate words is not itself highlighted.
    if (position.start === position.end) continue;

    const previous = ranges[ranges.length - 1];

    if (
      previous &&
      previous.itemIndex === position.itemIndex &&
      position.start <= previous.end
    ) {
      previous.end = Math.max(previous.end, position.end);
    } else {
      ranges.push({ ...position });
    }
  }

  return ranges;
}

/**
 * Search the PDF text layer and return match positions for the viewer.
 * match_positions contains source text-item offsets for every occurrence.
 */
export async function searchPdf(
  file,
  term,
  { signal, onProgress } = {},
) {
  const searchTerm = String(term || '').trim();
  const needle = normalizeTextWithPositions([{ str: searchTerm }]).normalized;

  if (!needle || needle.length > 200) {
    throw new BrowserToolError('search_term_invalid');
  }

  const { doc, handle } = await openDoc(file);

  try {
    const pageMatches = [];
    let total = 0;

    for (let n = 1; n <= doc.numPages; n++) {
      checkAbort(signal);

      const page = await pdfOp(doc.getPage(n), 'page');

      let matchCount = 0;
      const matchPositions = [];

      try {
        const content = await pdfOp(page.getTextContent(), 'text');

        const { normalized, positions } =
          normalizeTextWithPositions(content.items);

        let index = normalized.indexOf(needle);

        while (index !== -1) {
          const ranges = getMatchRanges(
            positions,
            index,
            needle.length,
          );

          matchCount++;

          matchPositions.push({
            ranges,
          });

          // Move forward by one character so overlapping matches are found.
          index = normalized.indexOf(needle, index + 1);
        }
      } finally {
        page.cleanup();
      }

      if (matchCount > 0) {
        pageMatches.push({
          page: n,
          matches: matchCount,
          match_positions: matchPositions,
        });

        total += matchCount;
      }

      onProgress?.(n, doc.numPages);
    }

    return {
      search: {
        success: true,
        search_term: searchTerm,
        total_pages: doc.numPages,
        total_matches: total,
        pages: pageMatches.map((page) => page.page),
        page_matches: pageMatches,
        engine: 'browser',
      },
    };
  } finally {
    handle.release();
  }
}

/** Check whether the rendered page is visually blank. */
function isBlankCanvas(canvas) {
  const { width: w, height: h } = canvas;
  const data = canvas
    .getContext('2d')
    .getImageData(0, 0, w, h).data;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;

      if (
        Math.round(
          0.299 * data[i] +
          0.587 * data[i + 1] +
          0.114 * data[i + 2],
        ) < 255
      ) {
        return false;
      }
    }
  }

  return true;
}

/** Remove visually blank pages. */
export async function removeBlankPages(
  file,
  { signal, onProgress } = {},
) {
  const { doc, handle } = await openDoc(file);
  const blank = [];
  let total;

  try {
    total = doc.numPages;

    for (let n = 1; n <= total; n++) {
      checkAbort(signal);

      const canvas = await renderPage(
        doc,
        handle,
        n,
        BLANK_DPI,
      );

      if (isBlankCanvas(canvas)) blank.push(n);

      canvas.width = 0;
      canvas.height = 0;

      onProgress?.(n, total);
    }
  } finally {
    handle.release();
  }

  if (blank.length === 0) {
    throw new BrowserToolError('no_blank_pages');
  }

  if (blank.length === total) {
    throw new BrowserToolError('all_pages_blank');
  }

  const { PDFDocument } = await import('pdf-lib');
  let pdf;

  try {
    pdf = await PDFDocument.load(
      await file.arrayBuffer(),
      { updateMetadata: false },
    );
  } catch {
    throw new BrowserToolError('pdf_damaged');
  }

  for (const n of [...blank].reverse()) {
    pdf.removePage(n - 1);
  }

  const bytes = await pdf.save({ useObjectStreams: true });

  return {
    file: fileResult(
      new Blob([bytes], { type: 'application/pdf' }),
      `${baseName(file)}_no_blank.pdf`,
    ),
    removed: blank.length,
    kept: total - blank.length,
  };
}

/** Dispatch by the registry's browserFallback key. */
export function runBrowserTool(
  tool,
  { file, options, signal, onProgress },
) {
  switch (tool.browserFallback) {
    case 'pdf-to-jpg':
      return pdfToImages(file, {
        format: 'jpg',
        signal,
        onProgress,
      });

    case 'pdf-to-png':
      return pdfToImages(file, {
        format: 'png',
        signal,
        onProgress,
      });

    case 'pdf-to-text':
      return pdfToText(file, {
        signal,
        onProgress,
      });

    case 'search':
      return searchPdf(file, options.term, {
        signal,
        onProgress,
      });

    case 'remove-blank':
      return removeBlankPages(file, {
        signal,
        onProgress,
      });

    default:
      throw new BrowserToolError('engine_unavailable');
  }
}