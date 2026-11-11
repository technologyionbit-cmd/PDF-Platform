/*
 * Client-side PDF inspection with pdf.js, loaded lazily (only tool pages that
 * need page counts, thumbnails or metadata pull it in). Nothing is uploaded here.
 */
let libPromise = null;
const docs = new WeakMap(); // File -> Promise<PDFDocumentProxy>
const infos = new WeakMap(); // File -> Promise<info>

function loadLib() {
  if (!libPromise) {
    libPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      if (!lib.GlobalWorkerOptions.workerPort && !lib.GlobalWorkerOptions.workerSrc) {
        lib.GlobalWorkerOptions.workerSrc = worker.default;
      }
      return lib;
    });
  }
  return libPromise;
}

function openDoc(file) {
  if (!docs.has(file)) {
    const p = Promise.all([loadLib(), file.arrayBuffer()]).then(([lib, buf]) =>
      lib.getDocument({ data: new Uint8Array(buf), verbosity: 0, isEvalSupported: false }).promise,
    );
    p.catch(() => docs.delete(file));
    docs.set(file, p);
  }
  return docs.get(file);
}

/**
 * { pageCount, metadata: {title, author, subject, keywords}, encrypted, error }.
 * Never throws: unreadable or password-protected files return { pageCount: 0, … }.
 */
export function getPdfInfo(file) {
  if (!infos.has(file)) {
    const p = (async () => {
      try {
        const doc = await openDoc(file);
        let metadata = {};
        try {
          const meta = await doc.getMetadata();
          const i = meta?.info || {};
          metadata = { title: i.Title || '', author: i.Author || '', subject: i.Subject || '', keywords: i.Keywords || '' };
        } catch { /* metadata is optional */ }
        return { pageCount: doc.numPages, metadata, encrypted: false };
      } catch (err) {
        const encrypted = err?.name === 'PasswordException';
        return { pageCount: 0, metadata: {}, encrypted, error: encrypted ? 'This PDF is password-protected.' : 'This file could not be read as a PDF in the browser.' };
      }
    })();
    infos.set(file, p);
  }
  return infos.get(file);
}

/** Render one page to a PNG data URL about `width` px wide. */
export async function renderThumbnail(file, pageNumber, width = 160) {
  const doc = await openDoc(file);
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = (width * Math.min(2, window.devicePixelRatio || 1)) / base.width;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, canvas, viewport }).promise;
  page.cleanup();
  return canvas.toDataURL('image/png');
}
