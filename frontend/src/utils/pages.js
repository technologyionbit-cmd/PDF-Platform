/**
 * Parse a page selection such as "1, 3-5, 9" into a sorted, de-duplicated list.
 * Returns { pages } or { error }. Validation mirrors the previous Delete Pages UI.
 */
export function parsePageList(input, totalPages = 0) {
  const text = String(input || '').trim();
  if (!text) return { error: 'Please enter the page numbers.' };
  const pages = new Set();
  for (const part of text.split(',')) {
    const value = part.trim();
    if (!value) continue;
    if (/^\d+$/.test(value)) {
      const n = Number(value);
      if (n < 1) return { error: `Invalid page value: ${value}.` };
      pages.add(n);
      continue;
    }
    const range = value.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end < start) return { error: `Invalid page range: ${value}` };
      if (end - start > 10000) return { error: `Page range is too large: ${value}` };
      for (let p = start; p <= end; p += 1) pages.add(p);
      continue;
    }
    return { error: `Invalid page value: ${value}. Use numbers like 2,4,7 or ranges like 2-4.` };
  }
  const list = [...pages].sort((a, b) => a - b);
  if (list.length === 0) return { error: 'Please enter at least one valid page number.' };
  if (totalPages > 0 && list.some((p) => p > totalPages)) return { error: `Page number cannot exceed ${totalPages}.` };
  return { pages: list };
}

/** Compress [1,2,3,5,7,8] into "1-3, 5, 7-8". */
export function formatPageList(pages) {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const start = sorted[i];
    let end = start;
    while (sorted[i + 1] === end + 1) {
      end = sorted[i + 1];
      i += 1;
    }
    out.push(start === end ? String(start) : `${start}-${end}`);
  }
  return out.join(', ');
}

/** Parse "3,1,2" into numbers (no range syntax: organize needs every page exactly once). */
export function parsePageOrder(input) {
  const parts = String(input || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return { error: 'Please enter a new page order.' };
  if (parts.some((p) => !/^\d+$/.test(p))) return { error: 'Page order must contain only page numbers separated by commas.' };
  return { order: parts.map(Number) };
}
