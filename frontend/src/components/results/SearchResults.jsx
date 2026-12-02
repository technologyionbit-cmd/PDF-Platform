import { useState, useEffect, useRef } from 'react';
import useObjectUrl from '../../hooks/useObjectUrl';
import Icon from '../common/Icon';
import SpotArt from '../illustrations/SpotArt';
import { useT } from '../../i18n';
import { formatNumber } from '../../utils/format';
import { loadPdfLib, acquirePdf, pdfOp } from '../../services/pdf';

/**
 * Normalize a single string while tracking each normalized character's
 * start and end offsets in the original source string.
 */
function normalizeStringWithOffsets(source) {
  let normalized = '';
  const offsets = [];

  for (let offset = 0; offset < source.length;) {
    const codePoint = source.codePointAt(offset);
    const character = String.fromCodePoint(codePoint);
    const start = offset;
    const end = offset + character.length;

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
        offsets.push({ start, end });
        continue;
      }

      normalized += part;
      for (let i = 0; i < part.length; i++) {
        offsets.push({ start, end });
      }
    }

    offset = end;
  }

  return { normalized, offsets };
}

/**
 * Render a PDF page with searchable text highlighting.
 * Uses the application's shared PDF.js worker.
 */
function SearchPdfPage({ file, pageNumber, matches, searchTerm }) {
  const canvasRef = useRef(null);
  const textLayerRef = useRef(null);
  const pageInnerRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let handle = null;
    let renderTask = null;
    let textLayer = null;
    let page = null;
    let canvas = null;

    async function renderPage() {
      try {
        setError('');

        const pdfjs = await loadPdfLib();
        if (cancelled) return;

        handle = acquirePdf(file);
        const doc = await handle.doc;

        if (cancelled) return;

        page = await pdfOp(doc.getPage(pageNumber), 'getPage');

        const viewport = page.getViewport({ scale: 1.35 });
        canvas = canvasRef.current;

        if (!canvas) return;

        const context = canvas.getContext('2d');
        const outputScale = window.devicePixelRatio || 1;

        canvas.width = Math.ceil(viewport.width * outputScale);
        canvas.height = Math.ceil(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const container = textLayerRef.current;
        if (!container) return;

        container.replaceChildren();
        container.style.position = 'absolute';
        container.style.top = '0';
        container.style.left = '0';
        container.style.width = `${viewport.width}px`;
        container.style.height = `${viewport.height}px`;

        renderTask = handle.track(
          page.render({
            canvasContext: context,
            canvas,
            viewport,
            transform: outputScale !== 1
              ? [outputScale, 0, 0, outputScale, 0, 0]
              : null,
          })
        );

        const textContent = await pdfOp(
          page.getTextContent(),
          'text'
        );

        if (cancelled) return;

        await pdfOp(renderTask.promise, 'render');

        if (cancelled) return;

        textLayer = new pdfjs.TextLayer({
          textContentSource: textContent,
          container,
          viewport,
        });

        await textLayer.render();

        if (cancelled) return;

        requestAnimationFrame(() => {
          if (cancelled) return;
          applyHighlightsFromItems(
            pdfjs,
            viewport,
            textContent,
            container,
            matches,
            searchTerm,
            pageInnerRef.current
          );
        });
      } catch (err) {
        if (
          !cancelled &&
          err?.name !== 'RenderingCancelledException' &&
          err?.name !== 'AbortException'
        ) {
          console.error('PDF search viewer error:', err);
          setError('Unable to display this PDF page.');
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;

      textLayer?.cancel();

      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Render task may already be complete.
        }
      }

      page?.cleanup();

      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }

      handle?.release();
    };
  }, [file, pageNumber, matches, searchTerm]);

  return (
    <div className="search-pdf-page">
      {error ? (
        <p role="alert" className="option-hint">
          {error}
        </p>
      ) : (
        <div
          ref={pageInnerRef}
          className="search-pdf-page-inner"
          style={{ position: 'relative' }}
        >
          <canvas ref={canvasRef} />
          <div
            ref={textLayerRef}
            className="textLayer search-text-layer"
          />
        </div>
      )}
    </div>
  );
}

/**
 * Draw highlight overlays inside `pageInner` using PDF.js text items
 * transformed directly into viewport coordinates.
 */
function applyHighlightsFromItems(
  pdfjs,
  viewport,
  textContent,
  container,
  matches,
  searchTerm,
  pageInner
) {
  if (!pageInner) return;

  container
    ?.querySelectorAll('.search-highlight-overlay')
    .forEach((el) => el.remove());

  pageInner
    .querySelectorAll('.search-highlight-overlay')
    .forEach((el) => el.remove());

  const query = normalizeStringWithOffsets(
    String(searchTerm || '').trim()
  ).normalized.trim();

  if (!query) {
    console.warn('PDF highlighting: no search term available', matches);
    return;
  }

  const items = Array.isArray(textContent?.items) ? textContent.items : [];
  let highlightedCount = 0;
  let firstHighlight = null;

  for (const item of items) {
    if (!item || typeof item.str !== 'string' || !item.str) continue;

    const str = item.str;
    const { normalized: normStr, offsets } = normalizeStringWithOffsets(str);
    let searchFrom = 0;

    const tx = pdfjs.Util.transform(viewport.transform, item.transform);
    const fontHeight =
      Math.hypot(tx[2], tx[3]) || item.height * viewport.scale || 14;
    const totalWidth = (item.width || 0) * viewport.scale;
    const baseX = tx[4];
    const baseY = tx[5];

    while (searchFrom < normStr.length) {
      const idx = normStr.indexOf(query, searchFrom);
      if (idx === -1) break;

      const startOffset = offsets[idx]?.start ?? 0;
      const endOffset =
        offsets[Math.min(idx + query.length - 1, offsets.length - 1)]?.end ??
        str.length;

      const startRatio = str.length > 0 ? startOffset / str.length : 0;
      const matchRatio =
        str.length > 0
          ? Math.max((endOffset - startOffset) / str.length, 0)
          : 1;

      const left = baseX + totalWidth * startRatio;
      const width = Math.max(totalWidth * matchRatio, 8);
      const height = fontHeight * 1.15;
      const top = baseY - fontHeight * 0.9;

      const highlight = document.createElement('div');
      highlight.className = 'search-highlight-overlay';
      highlight.style.position = 'absolute';
      highlight.style.left = `${left}px`;
      highlight.style.top = `${top}px`;
      highlight.style.width = `${width}px`;
      highlight.style.height = `${height}px`;
      highlight.style.backgroundColor = 'rgba(255, 230, 0, 0.45)';
      highlight.style.borderRadius = '2px';
      highlight.style.zIndex = '20';
      highlight.style.pointerEvents = 'none';

      pageInner.appendChild(highlight);
      if (!firstHighlight) firstHighlight = highlight;
      highlightedCount += 1;

      searchFrom = idx + query.length;
    }
  }

  if (firstHighlight) {
    firstHighlight.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }

  console.info(
    `PDF highlighting: ${highlightedCount} highlight rectangle(s) created.`
  );
}

export default function SearchResults({
  data,
  file,
  onAgain,
  onNewSearch,
}) {
  const t = useT();
  const pages = data.page_matches || [];

  const [index, setIndex] = useState(0);

  const url = useObjectUrl(
    data.total_matches ? file : null
  );

  const current = pages[index]?.page;
  const currentMatches = pages[index]?.match_positions || [];

  const term = (
    <bdi>“{data.search_term}”</bdi>
  );

  if (!data.total_matches) {
    return (
      <div className="search-results is-empty" aria-live="polite">
        <SpotArt name="search" size={150} />

        <h2 tabIndex={-1} id="result-title">
          {t('search.noMatchesFor')} {term}
        </h2>

        <p>{t('search.noMatchesHint')}</p>

        <div className="result-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onNewSearch}
          >
            <Icon name="search" size={18} />
            {t('search.somethingElse')}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={onAgain}
          >
            {t('search.another')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="search-results" aria-live="polite">
      <div className="search-summary">
        <div>
          <h2 tabIndex={-1} id="result-title">
            {t('count.matchesFor', {
              count: data.total_matches,
            })}{' '}
            {term}
          </h2>

          <p>
            {t('search.foundOn', {
              pages: t('count.pages', {
                count: pages.length,
              }),
            })}
          </p>
        </div>

        <div className="search-nav">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setIndex((i) => Math.max(0, i - 1))
            }
            disabled={index === 0}
          >
            <Icon name="chevron-left" size={16} />
            {t('common.previous')}
          </button>

          <span className="search-pos">
            {formatNumber(index + 1)} / {formatNumber(pages.length)}
          </span>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setIndex((i) =>
                Math.min(pages.length - 1, i + 1)
              )
            }
            disabled={index === pages.length - 1}
          >
            {t('common.next')}
            <Icon name="chevron-right" size={16} />
          </button>
        </div>
      </div>

      <ul
        className="chip-row search-pages"
        aria-label={t('search.matchingPages')}
      >
        {pages.map((pm, i) => (
          <li key={pm.page}>
            <button
              type="button"
              className={`chip ${i === index ? 'is-active' : ''}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              {t('common.pageN', { n: pm.page })}
              {' '}
              <span className="chip-count">
                {pm.matches}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {url && current && (
        <div className="search-viewer">
          <div className="search-viewer-bar">
            <span>
              {t('common.pageN', { n: current })}
            </span>

            <a
              href={`${url}#page=${current}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost btn-sm"
            >
              <Icon name="external-link" size={16} />
              {t('search.openTab')}
            </a>
          </div>

          <SearchPdfPage
            key={`${current}-${index}`}
            file={file}
            pageNumber={current}
            matches={currentMatches}
            searchTerm={data.search_term}
          />
        </div>
      )}

      <div className="result-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onNewSearch}
        >
          <Icon name="search" size={18} />
          {t('search.new')}
        </button>

        <button
          type="button"
          className="btn btn-ghost"
          onClick={onAgain}
        >
          {t('search.another')}
        </button>
      </div>
    </div>
  );
}