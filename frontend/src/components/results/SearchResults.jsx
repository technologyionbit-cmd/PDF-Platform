import { useState } from 'react';
import useObjectUrl from '../../hooks/useObjectUrl';
import Icon from '../common/Icon';
import SpotArt from '../illustrations/SpotArt';
import { useT } from '../../i18n';
import { formatNumber } from '../../utils/format';

/** Results of the PDF Search tool: matching pages, match counts and a page viewer. */
export default function SearchResults({ data, file, onAgain, onNewSearch }) {
  const t = useT();
  const pages = data.page_matches || [];
  const [index, setIndex] = useState(0);
  const url = useObjectUrl(data.total_matches ? file : null);
  const current = pages[index]?.page;
  const term = <bdi>“{data.search_term}”</bdi>;

  if (!data.total_matches) {
    return (
      <div className="search-results is-empty" aria-live="polite">
        <SpotArt name="search" size={150} />
        <h2 tabIndex={-1} id="result-title">{t('search.noMatchesFor')} {term}</h2>
        <p>{t('search.noMatchesHint')}</p>
        <div className="result-actions">
          <button type="button" className="btn btn-primary" onClick={onNewSearch}><Icon name="search" size={18} /> {t('search.somethingElse')}</button>
          <button type="button" className="btn btn-secondary" onClick={onAgain}>{t('search.another')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="search-results" aria-live="polite">
      <div className="search-summary">
        <div>
          <h2 tabIndex={-1} id="result-title">{t('count.matchesFor', { count: data.total_matches })} {term}</h2>
          <p>{t('search.foundOn', { pages: t('count.pages', { count: pages.length }) })}</p>
        </div>
        <div className="search-nav">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
            <Icon name="chevron-left" size={16} /> {t('common.previous')}
          </button>
          <span className="search-pos">{formatNumber(index + 1)} / {formatNumber(pages.length)}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((i) => Math.min(pages.length - 1, i + 1))} disabled={index === pages.length - 1}>
            {t('common.next')} <Icon name="chevron-right" size={16} />
          </button>
        </div>
      </div>
      <ul className="chip-row search-pages" aria-label={t('search.matchingPages')}>
        {pages.map((pm, i) => (
          <li key={pm.page}>
            <button type="button" className={`chip ${i === index ? 'is-active' : ''}`} aria-pressed={i === index} onClick={() => setIndex(i)}>
              {t('common.pageN', { n: pm.page })} <span className="chip-count">{pm.matches}</span>
            </button>
          </li>
        ))}
      </ul>
      {url && current && (
        <div className="search-viewer">
          <div className="search-viewer-bar">
            <span>{t('common.pageN', { n: current })}</span>
            <a href={`${url}#page=${current}`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
              <Icon name="external-link" size={16} /> {t('search.openTab')}
            </a>
          </div>
          <iframe key={current} src={`${url}#page=${current}`} title={t('search.viewerTitle', { n: current })} />
        </div>
      )}
      <p className="option-hint">{t('search.noHighlight')}</p>
      <div className="result-actions">
        <button type="button" className="btn btn-secondary" onClick={onNewSearch}><Icon name="search" size={18} /> {t('search.new')}</button>
        <button type="button" className="btn btn-ghost" onClick={onAgain}>{t('search.another')}</button>
      </div>
    </div>
  );
}
