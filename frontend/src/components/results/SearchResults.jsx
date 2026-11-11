import { useEffect, useState } from 'react';
import Icon from '../common/Icon';
import SpotArt from '../illustrations/SpotArt';
import { pluralise } from '../../utils/format';

/** Results of the PDF Search tool: matching pages, match counts and a page viewer. */
export default function SearchResults({ data, file, onAgain, onNewSearch }) {
  const pages = data.page_matches || [];
  const [index, setIndex] = useState(0);
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file || !data.total_matches) return undefined;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file, data.total_matches]);
  const current = pages[index]?.page;

  if (!data.total_matches) {
    return (
      <div className="search-results is-empty" aria-live="polite">
        <SpotArt name="search" size={150} />
        <h2 tabIndex={-1} id="result-title">No matches for “{data.search_term}”</h2>
        <p>No matches were found in the extracted PDF text. Scanned pages without a text layer can’t be searched.</p>
        <div className="result-actions">
          <button type="button" className="btn btn-primary" onClick={onNewSearch}><Icon name="search" size={18} /> Search for something else</button>
          <button type="button" className="btn btn-secondary" onClick={onAgain}>Search another PDF</button>
        </div>
      </div>
    );
  }
  return (
    <div className="search-results" aria-live="polite">
      <div className="search-summary">
        <div>
          <h2 tabIndex={-1} id="result-title">{pluralise(data.total_matches, 'match', 'matches')} for “{data.search_term}”</h2>
          <p>Found on {pluralise(pages.length, 'page')}. Select a page to view it.</p>
        </div>
        <div className="search-nav">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
            <Icon name="chevron-left" size={16} /> Previous
          </button>
          <span className="search-pos">{index + 1} / {pages.length}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((i) => Math.min(pages.length - 1, i + 1))} disabled={index === pages.length - 1}>
            Next <Icon name="chevron-right" size={16} />
          </button>
        </div>
      </div>
      <ul className="chip-row search-pages" aria-label="Matching pages">
        {pages.map((pm, i) => (
          <li key={pm.page}>
            <button type="button" className={`chip ${i === index ? 'is-active' : ''}`} aria-pressed={i === index} onClick={() => setIndex(i)}>
              Page {pm.page} <span className="chip-count">{pm.matches}</span>
            </button>
          </li>
        ))}
      </ul>
      {url && current && (
        <div className="search-viewer">
          <div className="search-viewer-bar">
            <span>Page {current}</span>
            <a href={`${url}#page=${current}`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
              <Icon name="external-link" size={16} /> Open in new tab
            </a>
          </div>
          <iframe key={current} src={`${url}#page=${current}`} title={`PDF viewer – page ${current}`} />
        </div>
      )}
      <p className="option-hint">Matching pages are listed; highlighting inside the PDF is not available in this version.</p>
      <div className="result-actions">
        <button type="button" className="btn btn-secondary" onClick={onNewSearch}><Icon name="search" size={18} /> New search</button>
        <button type="button" className="btn btn-ghost" onClick={onAgain}>Search another PDF</button>
      </div>
    </div>
  );
}
