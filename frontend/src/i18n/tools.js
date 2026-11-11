// Translated registry text. Keys are generated for English from config/tools.js
// (see locales/en.js), so the registry stays the single source of truth.
import { CATEGORIES, TOOLS } from '../config/tools';
import { toolByEnglishName } from './messages';

/** field: name | short | description | action | processing | output */
export function toolText(t, tool, field = 'name') {
  return t(`tool.${tool.id}.${field}`);
}

export function categoryText(t, id, field = 'name') {
  return t(`cat.${id}.${field}`);
}

/**
 * processing_jobs.operation_type is usually the input file name, but some endpoints store an
 * English label ("Merge PDF Files", "Word to PDF"). Labels are shown as the translated tool name;
 * file names are returned unchanged.
 */
export function operationText(t, op) {
  const tool = toolByEnglishName(op);
  return tool ? toolText(t, tool) : op;
}

/** Search in the active language and in English (keywords stay English, names translate). */
export function searchToolsI18n(t, query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  if (!q) return TOOLS;
  const words = q.split(/\s+/);
  return TOOLS.filter((tool) => {
    const hay = [
      tool.name, tool.short, tool.keywords || '', CATEGORIES.find((c) => c.id === tool.category)?.name || '',
      toolText(t, tool, 'name'), toolText(t, tool, 'short'), t(`tool.${tool.id}.keywords`), categoryText(t, tool.category),
    ].join(' ').toLocaleLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
