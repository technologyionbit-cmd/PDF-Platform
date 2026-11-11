import { useId, useMemo, useState } from 'react';
import { CATEGORIES, TOOL_COUNT } from '../../config/tools';
import ToolCard from './ToolCard';
import Icon from '../common/Icon';
import { EmptyState } from '../common/ui';
import { useT } from '../../i18n';
import { categoryText, searchToolsI18n } from '../../i18n/tools';

/**
 * Complete tool gallery: search + category filter, tools grouped by category.
 * Every registry tool appears exactly once.
 */
export default function ToolGallery({ initialCategory = 'all', headingLevel = 2, onCategoryChange }) {
  const t = useT();
  const [category, setCategory] = useState(CATEGORIES.some((c) => c.id === initialCategory) ? initialCategory : 'all');
  const [query, setQuery] = useState('');
  const searchId = useId();
  const results = useMemo(() => searchToolsI18n(t, query), [t, query]);
  const groups = CATEGORIES
    .filter((c) => category === 'all' || c.id === category)
    .map((c) => ({ ...c, tools: results.filter((tool) => tool.category === c.id) }))
    .filter((g) => g.tools.length);
  const shown = groups.reduce((n, g) => n + g.tools.length, 0);
  const H = `h${headingLevel}`;
  const choose = (id) => { setCategory(id); onCategoryChange?.(id); };

  return (
    <div className="gallery">
      <div className="gallery-toolbar">
        <div className="search-field">
          <Icon name="search" size={18} className="search-field-icon" />
          <label htmlFor={searchId} className="visually-hidden">{t('gallery.searchLabel')}</label>
          <input
            id={searchId}
            type="search"
            placeholder={t('gallery.searchPlaceholder', { count: TOOL_COUNT })}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="chip-row" role="group" aria-label={t('gallery.filterLabel')}>
          <button type="button" className={`chip ${category === 'all' ? 'is-active' : ''}`} aria-pressed={category === 'all'} onClick={() => choose('all')}>
            {t('gallery.all')}
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className={`chip ${category === c.id ? 'is-active' : ''}`} aria-pressed={category === c.id} onClick={() => choose(c.id)}>
              {categoryText(t, c.id)}
            </button>
          ))}
        </div>
      </div>
      <p className="visually-hidden" aria-live="polite">{t('count.toolsShown', { count: shown })}</p>
      {groups.length === 0 ? (
        <EmptyState art="search" title={t('gallery.noResults')}>
          {t('gallery.noResultsHint')}
        </EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.id} className="gallery-group" aria-labelledby={`cat-${g.id}`} id={`category-${g.id}`}>
            <div className="gallery-group-head">
              <H id={`cat-${g.id}`} className="gallery-group-title">{categoryText(t, g.id)}</H>
              <p>{categoryText(t, g.id, 'blurb')}</p>
            </div>
            <div className="tool-grid">
              {g.tools.map((tool) => <ToolCard key={tool.id} tool={tool} headingLevel={headingLevel + 1} />)}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
