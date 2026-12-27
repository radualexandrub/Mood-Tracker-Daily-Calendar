// src/app/tracker.ts: Shared types, limits and predefined choices for the mood & tasks tracker
/** A mood value that can be stored for the day. */
export type Mood = 'angry' | 'sad' | 'neutral' | 'happy';

/** Available moods and their display labels. */
export const MOODS: { id: Mood; label: string }[] = [
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry' },
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
];

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/** The supported customizable "task"'s text colors. */
export type TaskColor = 'default' | 'yellow' | 'green' | 'red';

/** A single non-empty task saved as part of a day entry. */
export interface Task {
  text: string;
  color: TaskColor;
}

export const WEATHER_CONDITIONS = ['sunny', 'cloudy', 'rainy', 'snowy', 'heat'] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

export interface DayWeather {
  condition: WeatherCondition;
  temperatureC: number;
  location: string;
}

/** Everything stored for one day. */
export interface DayEntry {
  mood: Mood | null;
  themes: string[];
  tasks: Task[];
  weather?: DayWeather;
}

/** Available task colors and their display labels. */
export const TASK_COLORS: { id: TaskColor; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'red', label: 'Red' },
];

/** Predefined day themes. Edit this list to change the choices shown in the day dialog. */
export const THEMES: string[] = [
  'Work', 'Productive', 'Clean', 'Outside', 'Groceries',
  'Shopping', 'Cook', 'Bake', 'Exercise', 'Games', 'Movies', 'Social',
];

/** Maximum number of themes and tasks allowed on one day. */
export const MAX_TASKS = 4;
export const MAX_THEMES = 4;

/** Maximum stored character lengths for task and theme text. */
export const TASK_MAX_LENGTH = 128;
export const THEME_MAX_LENGTH = 32;

/** Inclusive bounds for year navigation and the restored selected year. */
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

const isMood = (value: unknown): value is Mood => MOODS.some(m => m.id === value);
const isTaskColor = (value: unknown): value is TaskColor => TASK_COLORS.some(c => c.id === value);

function normalizeWeather(value: unknown): DayWeather | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const condition = WEATHER_CONDITIONS.find(item => item === raw['condition']);
  if (!condition
    || typeof raw['temperatureC'] !== 'number'
    || !Number.isFinite(raw['temperatureC'])
    || typeof raw['location'] !== 'string') {
    return null;
  }
  return { condition, temperatureC: raw['temperatureC'], location: raw['location'].slice(0, 100) };
}

function hasLoggedContent(entry: DayEntry): boolean {
  return !!entry.mood || entry.themes.length > 0 || entry.tasks.length > 0;
}

/**
 * The validation and cleanup boundary for values entering the day store.
 * Unknown moods become null, unknown task colors become `default`, and text is trimmed,
 * length-limited, and capped by the per-day item limits. Returns null when no valid data remains.
 * Used for dialog results, deletes, and data loaded from localStorage.
 */
export function normalizeEntry(value: unknown): DayEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { mood?: unknown; themes?: unknown; tasks?: unknown; weather?: unknown };

  const mood = isMood(raw.mood) ? raw.mood : null;
  const weather = normalizeWeather(raw.weather);

  const themes = Array.isArray(raw.themes)
    ? [...new Set(raw.themes
        .filter((t): t is string => typeof t === 'string')
        .map(t => t.trim().slice(0, THEME_MAX_LENGTH))
        .filter(Boolean))].slice(0, MAX_THEMES)
    : [];

  const tasks: Task[] = [];
  for (const item of Array.isArray(raw.tasks) ? raw.tasks : []) {
    const text = typeof item?.text === 'string' ? item.text.trim().slice(0, TASK_MAX_LENGTH) : '';
    if (text) tasks.push({ text, color: isTaskColor(item.color) ? item.color : 'default' });
    if (tasks.length === MAX_TASKS) break;
  }

  return mood || themes.length || tasks.length || weather
    ? { mood, themes, tasks, ...(weather ? { weather } : {}) }
    : null;
}

// ---------- Import / export ----------
export const EXPORT_APP_ID = 'mood-tracker-calendar';
export const EXPORT_VERSION = 1;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export type ImportMode = 'add' | 'update' | 'overwrite';

/** The valid days of one calendar year found in an import file. */
export interface ImportedYear {
  year: number;
  days: Record<string, DayEntry>;
}

export interface ParsedImport {
  years: ImportedYear[];
  valid: number;
  skipped: number;
}

export interface ImportSummary {
  entries: Record<string, DayEntry>;
  added: number;
  replaced: number;
  removed: number;
  unchanged: number;
}

/** An import validation error with a message suitable for displaying to the user. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

/** Rejects dates like 2026-02-31 that match the ISO pattern but do not exist. */
function isRealDate(iso: string): boolean {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/** Validates a JSON export and groups its valid days by year. */
export function parseImport(text: string): ParsedImport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('The file is not valid JSON.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ImportError('This is not a file exported by this app.');
  }
  const file = data as { appId?: unknown; version?: unknown; entries?: unknown };
  if (file.appId !== EXPORT_APP_ID) throw new ImportError('This is not a file exported by this app.');
  if (file.version !== EXPORT_VERSION) throw new ImportError('This export version is not supported.');
  if (!file.entries || typeof file.entries !== 'object' || Array.isArray(file.entries)) {
    throw new ImportError('The file has no "entries" section.');
  }

  const byYear = new Map<number, Record<string, DayEntry>>();
  let valid = 0;
  let skipped = 0;
  for (const [iso, value] of Object.entries(file.entries)) {
    const year = Number(iso.slice(0, 4));
    const entry = ISO_DATE.test(iso) && isRealDate(iso) && year >= MIN_YEAR && year <= MAX_YEAR
      ? normalizeEntry(value)
      : null;
    if (!entry) {
      skipped++;
      continue;
    }

    const days = byYear.get(year) ?? {};
    days[iso] = entry;
    byYear.set(year, days);
    valid++;
  }
  if (!valid) throw new ImportError('No valid days found in this file.');

  return {
    years: [...byYear].map(([year, days]) => ({ year, days })).sort((a, b) => a.year - b.year),
    valid,
    skipped,
  };
}

/** Parses the app's spreadsheet-friendly CSV format. */
export function parseCsvImport(text: string): ParsedImport {
  const rows = parseCsvRows(text, detectCsvDelimiter(text));
  const header = rows.shift()?.map(value => value.trim().replace(/^\uFEFF/, '').toLowerCase());
  if (!header) throw new ImportError('The CSV file is empty.');

  const columns = new Map<string, number>();
  for (let i = 0; i < header.length; i++) {
    if (header[i] && columns.has(header[i])) throw new ImportError(`The CSV has a duplicate "${header[i]}" column.`);
    if (header[i]) columns.set(header[i], i);
  }
  const dateColumn = columns.get('date');
  const moodColumn = columns.get('mood');
  if (dateColumn === undefined || moodColumn === undefined) {
    throw new ImportError('The CSV must have "date" and "mood" columns.');
  }
  const themeColumns = Array.from({ length: MAX_THEMES }, (_, i) => columns.get(`theme_${i + 1}`));
  if (themeColumns.some(column => column === undefined)) {
    throw new ImportError('The CSV must have "theme_1" to "theme_4" columns.');
  }
  const taskColumns = Array.from({ length: MAX_TASKS }, (_, i) => columns.get(`task_${i + 1}`));
  if (taskColumns.slice(0, 3).some(column => column === undefined)) {
    throw new ImportError('The CSV must have "task_1" to "task_3" columns.');
  }

  const byYear = new Map<number, Record<string, DayEntry>>();
  let skipped = 0;
  for (const row of rows) {
    if (row.every(value => !value.trim())) continue;

    const iso = parseCsvDate(csvValue(row, dateColumn));
    if (!iso) {
      skipped++;
      continue;
    }
    const year = Number(iso.slice(0, 4));
    if (!isRealDate(iso) || year < MIN_YEAR || year > MAX_YEAR) {
      skipped++;
      continue;
    }

    const themes = themeColumns.map(column => csvValue(row, column));
    const tasks = taskColumns
      .map(column => csvValue(row, column))
      .filter(Boolean)
      .map(text => ({ text, color: 'default' }));
    const moodValue = csvValue(row, moodColumn).toLowerCase();
    const mood = MOODS.find(item => item.id === moodValue || item.label.toLowerCase() === moodValue)?.id ?? null;
    const entry = normalizeEntry({ mood, themes, tasks });
    if (!entry) {
      skipped++;
      continue;
    }

    const days = byYear.get(year) ?? {};
    days[iso] = entry;
    byYear.set(year, days);
  }

  const years = [...byYear].map(([year, days]) => ({ year, days })).sort((a, b) => a.year - b.year);
  const valid = years.reduce((sum, year) => sum + Object.keys(year.days).length, 0);
  if (!valid) throw new ImportError('No valid days found in this CSV file. Check the date column and make sure it contains valid dates.');
  return { years, valid, skipped };
}

/**
 * Excel may save the exported ISO date `2026-12-01` as `01/12/2026`.
 * Interpret ambiguous slash dates as day/month/year to preserve the same day
 */
function parseCsvDate(value: string): string | null {
  if (ISO_DATE.test(value)) return value;
  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(value);
  if (!match) return null;

  const first = Number(match[1]);
  const second = Number(match[2]);
  const year = Number(match[3]);
  const dayFirst = match[0].includes('.')
    || first > 12
    || (first <= 12 && second <= 12);
  const month = dayFirst ? second : first;
  const day = dayFirst ? first : second;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function csvValue(row: string[], column: number | undefined): string {
  if (column === undefined) return '';
  const value = (row[column] ?? '').trim();
  return /^'[\s]*[=+\-@]/.test(value) ? value.slice(1) : value;
}

function detectCsvDelimiter(text: string): ',' | ';' | '\t' {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted && (char === '\r' || char === '\n')) {
      break;
    } else if (!quoted && char in counts) {
      counts[char as keyof typeof counts]++;
    }
  }
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] || ',') as ',' | ';' | '\t';
}

function parseCsvRows(text: string, delimiter: ',' | ';' | '\t'): string[][] {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === delimiter || char === '\r' || char === '\n') {
      row.push(field);
      field = '';
      closedQuote = false;
      if (char === delimiter) continue;
      rows.push(row);
      row = [];
      if (char === '\r' && text[i + 1] === '\n') i++;
      continue;
    }
    if (char === '"' && !field && !closedQuote) {
      quoted = true;
      continue;
    }
    if (closedQuote || char === '"') throw new ImportError('The CSV contains invalid quoting.');
    field += char;
  }

  if (quoted) throw new ImportError('The CSV contains an unclosed quoted field.');
  if (field || row.length || closedQuote) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length) rows[0][0] = rows[0][0].replace(/^\uFEFF/, '');
  return rows;
}

/** Merges imported years, optionally limiting overwrite cleanup to a zero-based month. */
export function mergeEntries(
  current: Record<string, DayEntry>, years: ImportedYear[], mode: ImportMode, month?: number,
): ImportSummary {
  const entries = { ...current };
  let added = 0;
  let replaced = 0;
  let removed = 0;
  let unchanged = 0;

  if (mode === 'overwrite') {
    const touchedYears = new Set(years.map(year => year.year));
    const importedDates = new Set(years.flatMap(year => Object.keys(year.days)));
    for (const iso of Object.keys(current)) {
      const inScope = month === undefined || Number(iso.slice(5, 7)) === month + 1;
      if (inScope && touchedYears.has(Number(iso.slice(0, 4))) && !importedDates.has(iso)) {
        delete entries[iso];
        removed++;
      }
    }
  }

  for (const { days } of years) {
    for (const [iso, entry] of Object.entries(days)) {
      const existing = current[iso];
      if (mode === 'add' && existing) {
        if (hasLoggedContent(existing) || !hasLoggedContent(entry)) {
          unchanged++;
          if (!existing.weather && entry.weather) {
            entries[iso] = { ...existing, weather: entry.weather };
          }
        } else {
          entries[iso] = {
            ...entry,
            ...(!entry.weather && existing.weather ? { weather: existing.weather } : {}),
          };
          added++;
        }
        continue;
      }
      if (current[iso]) replaced++;
      else added++;
      entries[iso] = entry;
    }
  }

  return { entries, added, replaced, removed, unchanged };
}

// ---------- Bulk edit ----------
export type BulkThemeMode = 'add' | 'replace' | 'remove';
export interface BulkOutcome {
  entries: Record<string, DayEntry>;
  updated: number;
  unchanged: number;
  limited: number;
}
/** Applies themes and an optional mood to selected days without changing their tasks. */
export function applyBulkThemes(
  current: Record<string, DayEntry>, isos: string[], themes: string[], mode: BulkThemeMode, mood?: Mood,
): BulkOutcome {
  const entries = { ...current };
  let updated = 0;
  let unchanged = 0;
  let limited = 0;

  for (const iso of isos) {
    const existing = current[iso];
    const old = existing?.themes ?? [];
    let next: string[];
    if (mode === 'replace') {
      next = themes;
    } else if (mode === 'remove') {
      next = old.filter(theme => !themes.includes(theme));
    } else {
      next = [...old, ...themes.filter(theme => !old.includes(theme))];
      if (next.length > MAX_THEMES) {
        limited++;
        next = next.slice(0, MAX_THEMES);
      }
    }

    const entry = normalizeEntry({
      mood: mood ?? existing?.mood ?? null,
      tasks: existing?.tasks ?? [],
      themes: next,
      weather: existing?.weather,
    });
    const themesUnchanged = JSON.stringify(entry?.themes ?? []) === JSON.stringify(old);
    const moodUnchanged = (entry?.mood ?? null) === (existing?.mood ?? null);
    if (themesUnchanged && moodUnchanged) {
      unchanged++;
      continue;
    }
    updated++;
    if (entry) entries[iso] = entry;
    else delete entries[iso];
  }
  return { entries, updated, unchanged, limited };
}
