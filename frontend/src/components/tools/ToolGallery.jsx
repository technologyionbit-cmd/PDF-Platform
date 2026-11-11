import { useId, useMemo, useState } from 'react';
import { CATEGORIES, searchTools, TOOL_COUNT } from '../../config/tools';
import ToolCard from './ToolCard';
import Icon from '../common/Icon';
import { EmptyState } from '../common/ui';

/**
 * Complete tool gallery: search + category filter, tools grouped by category.
 * Every registry tool appears exactly once.
 */
export default function ToolGallery({ initialCategory = 'all', headingLevel = 2, onCategoryChange }) {
  const [category, setCategory] = useState(CATEGORIES.some((c) => c.id === initialCategory) ? initialCategory : 'all');
  const [query, setQuery] = useState('');
  const searchId = useId();
  const results = useMemo(() => searchTools(query), [query]);
  const groups = CATEGORIES
    .filter((c) => category === 'all' || c.id === category)
    .map((c) => ({ ...c, tools: results.filter((t) => t.category === c.id) }))
    .filter((g) => g.tools.length);
  const shown = groups.reduce((n, g) => n + g.tools.length, 0);
  const H = `h${headingLevel}`;
  const choose = (id) => { setCategory(id); onCategoryChange?.(id); };

  return (
    <div className="gallery">
      <div className="gallery-toolbar">
        <div className="search-field">
          <Icon name="search" size={18} className="search-field-icon" />
          <label htmlFor={searchId} className="visually-hidden">Search tools</label>
          <input
            id={searchId}
            type="search"
            placeholder={`Search ${TOOL_COUNT} tools`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="chip-row" role="group" aria-label="Filter by category">
          <button type="button" className={`chip ${category === 'all' ? 'is-active' : ''}`} aria-pressed={category === 'all'} onClick={() => choose('all')}>
            All tools
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className={`chip ${category === c.id ? 'is-active' : ''}`} aria-pressed={category === c.id} onClick={() => choose(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <p className="visually-hidden" aria-live="polite">{shown} {shown === 1 ? 'tool' : 'tools'} shown</p>
      {groups.length === 0 ? (
        <EmptyState art="search" title="No tools match your search">
          Try a different word, such as “merge”, “image” or “password”.
        </EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.id} className="gallery-group" aria-labelledby={`cat-${g.id}`} id={`category-${g.id}`}>
            <div className="gallery-group-head">
              <H id={`cat-${g.id}`} className="gallery-group-title">{g.name}</H>
              <p>{g.blurb}</p>
            </div>
            <div className="tool-grid">
              {g.tools.map((t) => <ToolCard key={t.id} tool={t} headingLevel={headingLevel + 1} />)}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
