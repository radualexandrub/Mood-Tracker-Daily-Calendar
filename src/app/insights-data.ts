import { DayEntry, MAX_YEAR, MIN_YEAR, MONTHS, Mood } from './tracker';

export type ChartKind = 'bars' | 'lines';
export type InsightTab = 'overview' | 'themes-month' | 'themes-year' | 'weekdays';

export interface ChartCategory {
  key: string;
  label: string;
  days: number;
  counts: Record<Mood, number>;
  total: number;
}

export interface ChartView {
  title: string;
  kind: ChartKind;
  categories: ChartCategory[];
}

export interface ChartSpec {
  tab: InsightTab;
  month: number;
  // optional pinned year
  year: number | null;
}

export const INSIGHT_TABS: { id: InsightTab; label: string; usesMonth: boolean }[] = [
  { id: 'overview', label: 'Year overview', usesMonth: false },
  { id: 'themes-month', label: 'Themes by month', usesMonth: true },
  { id: 'themes-year', label: 'Themes by year', usesMonth: false },
  { id: 'weekdays', label: 'Weekdays', usesMonth: false },
];

/** Calculate a shared scale for the y axis across all four mood trends. */
export const maxCount = (categories: ChartCategory[]): number =>
  Math.max(0, ...categories.flatMap(category => Object.values(category.counts)));

/** Build the comparison year options */
export function yearsWithData(entries: Record<string, DayEntry>, ...extra: number[]): number[] {
  const years = new Set(extra.filter(year => year >= MIN_YEAR && year <= MAX_YEAR));
  for (const iso of Object.keys(entries)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    const year = Number(iso.slice(0, 4));
    if (year >= MIN_YEAR && year <= MAX_YEAR) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const category = (key: string, label: string): ChartCategory =>
  ({ key, label, days: 0, counts: { angry: 0, sad: 0, neutral: 0, happy: 0 }, total: 0 });

function addDay(cat: ChartCategory, entry: DayEntry): void {
  cat.days++;
  if (entry.mood) {
    cat.counts[entry.mood]++;
    cat.total++;
  }
}

function daysIn(entries: Record<string, DayEntry>, year: number, month: number | null): [string, DayEntry][] {
  const prefix = month === null ? `${year}-` : `${year}-${String(month + 1).padStart(2, '0')}-`;
  return Object.entries(entries).filter(([iso]) => {
    if (!iso.startsWith(prefix)) return false;
    const [entryYear, entryMonth, day] = iso.split('-').map(Number);
    const date = new Date(entryYear, entryMonth - 1, day);
    return date.getFullYear() === entryYear
      && date.getMonth() === entryMonth - 1
      && date.getDate() === day;
  });
}

/** X axis: the 12 months of the year. */
export function moodByMonth(entries: Record<string, DayEntry>, year: number): ChartCategory[] {
  const categories = MONTHS.map((name, i) => category(String(i), name.slice(0, 3)));
  for (const [iso, entry] of daysIn(entries, year, null)) {
    addDay(categories[Number(iso.slice(5, 7)) - 1], entry);
  }
  return categories;
}

/** Themes are ordered by use. Days with multiple themes count once under each theme. */
export function moodByTheme(entries: Record<string, DayEntry>, year: number, month: number | null): ChartCategory[] {
  const byTheme = new Map<string, ChartCategory>();
  for (const [, entry] of daysIn(entries, year, month)) {
    for (const theme of entry.themes) {
      let cat = byTheme.get(theme);
      if (!cat) byTheme.set(theme, cat = category(theme, theme));
      addDay(cat, entry);
    }
  }
  return [...byTheme.values()].sort((a, b) => b.days - a.days || a.label.localeCompare(b.label));
}

/** X axis: Monday to Sunday. */
export function moodByWeekday(entries: Record<string, DayEntry>, year: number, month: number | null): ChartCategory[] {
  const categories = WEEKDAYS.map(name => category(name, name));
  for (const [iso, entry] of daysIn(entries, year, month)) {
    const [y, m, d] = iso.split('-').map(Number);
    addDay(categories[(new Date(y, m - 1, d).getDay() + 6) % 7], entry);
  }
  return categories;
}

export function buildChart(entries: Record<string, DayEntry>, year: number, spec: ChartSpec): ChartView {
  switch (spec.tab) {
    case 'overview':
      return { title: `Moods by month, ${year}`, kind: 'lines', categories: moodByMonth(entries, year) };
    case 'themes-month':
      return {
        title: `Moods by theme, ${MONTHS[spec.month]} ${year}`,
        kind: 'bars',
        categories: moodByTheme(entries, year, spec.month),
      };
    case 'themes-year':
      return { title: `Moods by theme, ${year}`, kind: 'bars', categories: moodByTheme(entries, year, null) };
    case 'weekdays':
      return { title: `Moods by weekday, ${year}`, kind: 'bars', categories: moodByWeekday(entries, year, null) };
  }
}
