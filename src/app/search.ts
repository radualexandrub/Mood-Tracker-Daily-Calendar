import { DayEntry, Mood } from './tracker';

export interface SearchCriteria {
  query: string;
  moods: Mood[];
  themes: string[];
  year: number | null;
}

export const NO_CRITERIA: SearchCriteria = { query: '', moods: [], themes: [], year: null };
export const MIN_QUERY_LENGTH = 2;

export interface SearchHit {
  iso: string;
  entry: DayEntry;
}

export interface TextPart {
  text: string;
  match: boolean;
}

/** Lowercases text and removes combining marks for accent-insensitive matching 
 * Note: Uses String.prototype.normalize([form]) which returns a string 
 * with globally normalized Unicode text using one of the four
 * normalization forms defined in the Unicode Standard. Normalization changes the
 * "internal representation" of a string (its code point sequence), not how it
 * looks on screen, e.g. "café" still renders as "café", it is just stored
 * differently. Normalization forms:
 * - NFC    Canonical Composition. Compose where possible. Smallest, fastest
 *          form; the recommended default for storage and comparison.
 * - NFD    Canonical Decomposition. Split every composite character into
 *          base character(s) + combining marks. Best when you need to touch
 *          accents individually (stripping, re-styling, sorting by letter).
 * - NFKC   NFD + Compatibility Composition. Also folds visually/semantically
 *          compatible variants: ligatures ("ﬁ" → "fi"), full-width forms
 *          ("Ａ" → "A"), superscripts ("²" → "2"), micro sign ("µ" → "μ").
 * - NFKD   NFKC + Compatibility Decomposition. Most aggressive form.
 */
export function accentFold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Returns normalized query terms, or none when the query is too short */
export function queryWords(query: string): string[] {
  const trimmed = query.trim();
  return trimmed.length < MIN_QUERY_LENGTH ? [] : accentFold(trimmed).split(/\s+/);
}

/** Whether the criteria for moods and themes can produce results without a query alone */
export function hasCriteria(criteria: SearchCriteria): boolean {
  return queryWords(criteria.query).length > 0
    || criteria.moods.length > 0
    || criteria.themes.length > 0;
}

/** Finds matching days, newest first, applying text and selected filters */
export function searchDays(entries: Record<string, DayEntry>, criteria: SearchCriteria): SearchHit[] {
  if (!hasCriteria(criteria)) return [];
  const words = queryWords(criteria.query);
  return Object.entries(entries)
    .filter(([iso, entry]) => {
      if (criteria.year !== null && !iso.startsWith(`${criteria.year}-`)) return false;
      if (criteria.moods.length && (!entry.mood || !criteria.moods.includes(entry.mood))) return false;
      if (criteria.themes.length && !entry.themes.some(theme => criteria.themes.includes(theme))) return false;
      if (!words.length) return true;
      const text = accentFold([...entry.tasks.map(task => task.text), ...entry.themes].join('\n'));
      return words.every(word => text.includes(word));
    })
    .map(([iso, entry]) => ({ iso, entry }))
    .sort((a, b) => b.iso.localeCompare(a.iso));
}

/** Splits text into matching and non-matching parts for result highlighting */
export function highlight(text: string, words: string[]): TextPart[] {
  const foldedParts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const start = offset;
    offset += character.length;
    const folded = accentFold(character);
    foldedParts.push(folded);
    for (let i = 0; i < folded.length; i++) {
      starts.push(start);
      ends.push(offset);
    }
  }

  const folded = foldedParts.join('');
  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let index = folded.indexOf(word); index !== -1; index = folded.indexOf(word, index + 1)) {
      const start = starts[index];
      const end = ends[index + word.length - 1];
      if (start !== undefined && end !== undefined) marked.fill(true, start, end);
    }
  }

  const parts: TextPart[] = [];
  offset = 0;
  for (const character of text) {
    const match = marked[offset] ?? false;
    const previous = parts[parts.length - 1];
    if (previous && previous.match === match) previous.text += character;
    else parts.push({ text: character, match });
    offset += character.length;
  }
  return parts;
}
