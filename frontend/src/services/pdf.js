/*
 * Client-side PDF work with pdf.js, loaded lazily. Nothing is uploaded here.
 *
 * Resource lifecycle (Task 4 Phase 3):
 * - ONE shared pdf.js worker for the whole app (every caller, including the editors, goes
 *   through this module), created on first use.
 * - Documents are reference-counted. acquirePdf(file) returns a handle; release() drops it.
 *   With no handles left, a document stays open for KEEP_ALIVE_MS (so a page grid does not
 *   re-parse the file for every thumbnail), then its render tasks are cancelled / awaited and
 *   it is destroyed.
 * - The worker is destroyed only after every document is destroyed and nothing is rendering or
 *   queued for IDLE_MS. It is created again on the next use.
 * - A crashed or hung worker is detected by operation timeouts. The worker and every document
 *   on it are discarded (they cannot be used any more) and the operation is retried once on a
 *   fresh worker.
 * - Thumbnails: at most MAX_RENDERS render at the same time; each result is a JPEG Blob (the
 *   caller owns the object URL and revokes it); the canvas is released right after use.
 * Page counts and metadata are cached per File (small) so a destroyed document is not re-parsed.
 */
const KEEP_ALIVE_MS = 10000;
const IDLE_MS = 30000;
const MAX_RENDERS = 2;
const timeouts = { open: 45000, op: 20000 };

let libPromise = null;
let shared = null; // { worker, gen }
let generation = 0;
let idleTimer = null;
const entries = new Map(); // File -> entry
const infos = new WeakMap(); // File -> Promise<info>
const queue = []; // waiting thumbnail renders
let activeRenders = 0;
let pendingOpens = 0;
export const pdfStats = {
  workersCreated: 0, workersDestroyed: 0, workerResets: 0, docsOpened: 0, docsDestroyed: 0,
  activeRenders: 0, maxActiveRenders: 0, openDocs: 0, workerAlive: false,
};

class PdfTimeoutError extends Error {
  constructor(what) { super(`pdf.js ${what} timed out`); this.name = 'PdfTimeoutError'; }
}

function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new PdfTimeoutError(what)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/** The pdf.js library (lazy chunk). Also used by the editors (e.g. Util.transform). */
export function loadPdfLib() {
  if (!libPromise) {
    libPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
  }
  return libPromise;
}

function updateStats() {
  pdfStats.openDocs = entries.size;
  pdfStats.activeRenders = activeRenders;
  pdfStats.workerAlive = Boolean(shared && !shared.worker.destroyed);
}

function getWorker(lib) {
  if (!shared || shared.worker.destroyed) {
    shared = { worker: new lib.PDFWorker({ verbosity: 0 }), gen: ++generation };
    pdfStats.workersCreated++;
  }
  clearTimeout(idleTimer);
  idleTimer = null;
  updateStats();
  return shared;
}

function busy() {
  return entries.size > 0 || activeRenders > 0 || queue.length > 0 || pendingOpens > 0;
}

/** Destroy the shared worker once nothing has used it for IDLE_MS (documents are already destroyed). */
function scheduleIdle() {
  updateStats();
  if (busy() || !shared || idleTimer) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (busy() || !shared) return;
    shared.worker.destroy();
    shared = null;
    pdfStats.workersDestroyed++;
    updateStats();
  }, IDLE_MS);
}

/** The worker stopped answering: discard it and every document on it. */
function resetWorker(gen) {
  if (!shared || shared.gen !== gen) return; // already replaced
  for (const [file, entry] of entries) {
    if (entry.gen === gen) {
      clearTimeout(entry.closeTimer);
      entries.delete(file);
      entry.dead = true;
      entry.task?.destroy().catch(() => {}); // the worker is gone; do not wait for it
      pdfStats.docsDestroyed++;
    }
  }
  shared.worker.destroy();
  shared = null;
  pdfStats.workerResets++;
  pdfStats.workersDestroyed++;
  updateStats();
}

function openEntry(file) {
  let entry = entries.get(file);
  if (entry) return entry;
  entry = { file, refs: 0, renders: new Set(), closeTimer: null, task: null, gen: 0, dead: false };
  entries.set(file, entry);
  pendingOpens++;
  entry.doc = (async () => {
    try {
      const [lib, buf] = await Promise.all([loadPdfLib(), file.arrayBuffer()]);
      const { worker, gen } = getWorker(lib);
      entry.gen = gen;
      // useWasm: false keeps pdf.js on its JavaScript code paths. Otherwise the worker compiles
      // PostScript functions to WebAssembly, which the Content-Security-Policy (script-src 'self',
      // no 'wasm-unsafe-eval') blocks and reports; pdf.js then falls back to the same JS anyway.
      entry.task = lib.getDocument({ data: new Uint8Array(buf), worker, verbosity: 0, isEvalSupported: false, useWasm: false });
      try {
        const doc = await withTimeout(entry.task.promise, timeouts.open, 'open');
        pdfStats.docsOpened++;
        return doc;
      } catch (err) {
        if (err instanceof PdfTimeoutError) resetWorker(gen);
        throw err;
      }
    } finally {
      pendingOpens--;
    }
  })();
  entry.doc.catch(() => {
    // A file that cannot be opened is not kept.
    if (entries.get(file) === entry) { entries.delete(file); entry.task?.destroy().catch(() => {}); scheduleIdle(); }
  });
  updateStats();
  return entry;
}

async function closeEntry(entry) {
  if (entry.refs > 0 || entry.dead || entries.get(entry.file) !== entry) return;
  entries.delete(entry.file);
  entry.dead = true;
  // Rendering first: cancel what is still running and wait for it to settle, then the document.
  for (const r of entry.renders) r.cancel?.();
  await Promise.allSettled([...entry.renders].map((r) => r.promise));
  try { await entry.task?.destroy(); } catch { /* already gone */ }
  pdfStats.docsDestroyed++;
  scheduleIdle();
}

/**
 * Reference-counted access to the pdf.js document of a File.
 * handle.doc: Promise<PDFDocumentProxy>; handle.track(renderTask) lets a document close cancel it;
 * handle.release() must be called exactly once (extra calls are ignored).
 */
export function acquirePdf(file) {
  const entry = openEntry(file);
  entry.refs++;
  clearTimeout(entry.closeTimer);
  entry.closeTimer = null;
  let released = false;
  return {
    doc: entry.doc,
    gen: () => entry.gen,
    track(renderTask) {
      entry.renders.add(renderTask);
      renderTask.promise.finally(() => entry.renders.delete(renderTask)).catch(() => {});
      return renderTask;
    },
    release() {
      if (released) return;
      released = true;
      entry.refs = Math.max(0, entry.refs - 1);
      if (entry.refs === 0 && !entry.dead) {
        entry.closeTimer = setTimeout(() => closeEntry(entry), KEEP_ALIVE_MS);
      }
    },
  };
}

/** Run fn(doc, handle) with a document; retried once on a fresh worker if the worker stopped answering. */
async function withDocument(file, fn, retry = true) {
  const handle = acquirePdf(file);
  try {
    const doc = await handle.doc;
    return await fn(doc, handle);
  } catch (err) {
    if (err instanceof PdfTimeoutError) {
      resetWorker(handle.gen());
      handle.release();
      if (retry) return withDocument(file, fn, false);
      throw err;
    }
    throw err;
  } finally {
    handle.release();
  }
}

/** A page operation with the operation timeout. */
export function pdfOp(promise, what = 'operation') {
  return withTimeout(promise, timeouts.op, what);
}

/**
 * { pageCount, metadata: {title, author, subject, keywords}, encrypted, ownerPasswordProtected, error, timedOut }.
 * Never throws: unreadable or password-protected files return { pageCount: 0, … }.
 * encrypted: a password is needed to open the file. ownerPasswordProtected: the file opens
 * without a password but is still encrypted (owner / permissions password).
 * timedOut is true when reading took too long (the file may still be valid).
 */
export function getPdfInfo(file) {
  if (!infos.has(file)) {
    const p = (async () => {
      try {
        return await withDocument(file, async (doc) => {
          let metadata = {};
          let ownerPasswordProtected = false;
          try {
            const meta = await pdfOp(doc.getMetadata(), 'metadata');
            const i = meta?.info || {};
            metadata = { title: i.Title || '', author: i.Author || '', subject: i.Subject || '', keywords: i.Keywords || '' };
            ownerPasswordProtected = Boolean(i.EncryptFilterName);
          } catch (e) { if (e instanceof PdfTimeoutError) throw e; /* metadata is optional */ }
          return { pageCount: doc.numPages, metadata, encrypted: false, ownerPasswordProtected };
        });
      } catch (err) {
        const timedOut = err instanceof PdfTimeoutError;
        if (timedOut) infos.delete(file); // let a later call try again
        const encrypted = err?.name === 'PasswordException';
        return { pageCount: 0, metadata: {}, encrypted, ownerPasswordProtected: false, timedOut, error: encrypted ? 'This PDF is password-protected.' : 'This file could not be read as a PDF in the browser.' };
      }
    })();
    infos.set(file, p);
  }
  return infos.get(file);
}

function abortError() {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

/** Wait for a free render slot (MAX_RENDERS at a time). */
function renderSlot(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const job = { resolve, reject, signal };
    const onAbort = () => {
      const i = queue.indexOf(job);
      if (i >= 0) { queue.splice(i, 1); reject(abortError()); scheduleIdle(); }
    };
    job.cleanup = () => signal?.removeEventListener('abort', onAbort);
    signal?.addEventListener('abort', onAbort, { once: true });
    queue.push(job);
    pump();
  });
}

function pump() {
  while (activeRenders < MAX_RENDERS && queue.length) {
    const job = queue.shift();
    job.cleanup();
    activeRenders++;
    pdfStats.maxActiveRenders = Math.max(pdfStats.maxActiveRenders, activeRenders);
    updateStats();
    job.resolve();
  }
}

function freeSlot() {
  activeRenders--;
  updateStats();
  pump();
  scheduleIdle();
}

/**
 * Render one page to a JPEG Blob about `width` px wide (for <img src=URL.createObjectURL(blob)>;
 * the caller revokes the URL). Rejects with AbortError when `signal` aborts.
 */
export async function renderThumbnail(file, pageNumber, width = 160, { signal } = {}) {
  await renderSlot(signal);
  try {
    return await withDocument(file, async (doc, handle) => {
      if (signal?.aborted) throw abortError();
      const page = await pdfOp(doc.getPage(pageNumber), 'getPage');
      const base = page.getViewport({ scale: 1 });
      const scale = (width * Math.min(2, window.devicePixelRatio || 1)) / base.width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const task = handle.track(page.render({ canvasContext: ctx, canvas, viewport }));
        const onAbort = () => task.cancel();
        signal?.addEventListener('abort', onAbort, { once: true });
        try {
          await pdfOp(task.promise, 'render');
        } finally {
          signal?.removeEventListener('abort', onAbort);
          page.cleanup();
        }
        if (signal?.aborted) throw abortError();
        return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Thumbnail encoding failed'))), 'image/jpeg', 0.85));
      } finally {
        // Release the canvas backing store immediately (it can be several MB).
        canvas.width = 0;
        canvas.height = 0;
      }
    });
  } catch (err) {
    if (err?.name === 'RenderingCancelledException') throw abortError();
    throw err;
  } finally {
    freeSlot();
  }
}

// Development-only diagnostics for the QA suites (stripped from production builds).
if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__fhPdfStats = pdfStats;
  window.__fhPdf = {
    stats: pdfStats,
    /** Simulate a hard worker crash: the thread is killed without pdf.js knowing. */
    crashWorker() { const port = shared?.worker?.port; if (port && typeof port.terminate === 'function') { port.terminate(); return true; } return false; },
    setTimeouts(t) { Object.assign(timeouts, t); },
  };
}
