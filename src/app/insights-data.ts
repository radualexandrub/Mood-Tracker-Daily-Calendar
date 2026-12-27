import {
  DayEntry, MAX_YEAR, MIN_YEAR, MONTHS, MOODS, Mood, WEATHER_CONDITIONS, WeatherCondition,
} from './tracker';

export type ChartKind = 'bars' | 'lines';
export type InsightTab = 'overview' | 'weather-overview' | 'themes-month' | 'weather-year' | 'themes-year' | 'weekdays';

export type ChartSeries =
  | { key: Mood; label: string; type: 'mood' }
  | { key: WeatherCondition; label: string; type: 'weather' };

export interface ChartCategory {
  key: string;
  label: string;
  days: number;
  counts: Record<string, number>;
  total: number;
}

export interface ChartView {
  title: string;
  kind: ChartKind;
  categories: ChartCategory[];
  series: ChartSeries[];
}

export interface ChartSpec {
  tab: InsightTab;
  month: number;
  // optional pinned year
  year: number | null;
}

export const INSIGHT_TABS: { id: InsightTab; label: string; usesMonth: boolean }[] = [
  { id: 'overview', label: 'Year overview', usesMonth: false },
  { id: 'weather-overview', label: 'Weather overview', usesMonth: false },
  { id: 'themes-month', label: 'Themes by month', usesMonth: true },
  { id: 'weather-year', label: 'Moods by weather', usesMonth: false },
  { id: 'themes-year', label: 'Themes by year', usesMonth: false },
  { id: 'weekdays', label: 'Weekdays', usesMonth: false },
];

const MOOD_SERIES: ChartSeries[] = MOODS.map(mood => ({ key: mood.id, label: mood.label, type: 'mood' }));
const WEATHER_SERIES: ChartSeries[] = WEATHER_CONDITIONS.map(condition => ({
  key: condition,
  label: condition[0].toUpperCase() + condition.slice(1),
  type: 'weather',
}));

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

const category = (key: string, label: string, series: ChartSeries[] = MOOD_SERIES): ChartCategory =>
  ({ key, label, days: 0, counts: Object.fromEntries(series.map(item => [item.key, 0])), total: 0 });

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

/** X axis: the 12 months; each series counts days with a saved weather condition. */
export function weatherByMonth(entries: Record<string, DayEntry>, year: number): ChartCategory[] {
  const categories = MONTHS.map((name, i) => category(String(i), name.slice(0, 3), WEATHER_SERIES));
  for (const [iso, entry] of daysIn(entries, year, null)) {
    const condition = entry.weather?.condition;
    const cat = condition ? categories[Number(iso.slice(5, 7)) - 1] : undefined;
    if (!cat || !condition || !WEATHER_CONDITIONS.some(known => known === condition)) continue;
    cat.days++;
    cat.counts[condition]++;
    cat.total++;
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

/** X axis: weather conditions; each series counts the moods recorded on those days. */
export function moodByWeather(entries: Record<string, DayEntry>, year: number): ChartCategory[] {
  const categories = WEATHER_SERIES.map(series => category(series.key, series.label));
  const byCondition = new Map(categories.map(cat => [cat.key, cat]));
  for (const [, entry] of daysIn(entries, year, null)) {
    const categoryForDay = entry.weather ? byCondition.get(entry.weather.condition) : undefined;
    if (!categoryForDay) continue;
    categoryForDay.days++;
    if (entry.mood) {
      categoryForDay.counts[entry.mood]++;
      categoryForDay.total++;
    }
  }
  return categories;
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
      return {
        title: `Moods by month, ${year}`,
        kind: 'lines',
        categories: moodByMonth(entries, year),
        series: MOOD_SERIES,
      };
    case 'weather-overview':
      return {
        title: `Weather overview, ${year}`,
        kind: 'lines',
        categories: weatherByMonth(entries, year),
        series: WEATHER_SERIES,
      };
    case 'themes-month':
      return {
        title: `Moods by theme, ${MONTHS[spec.month]} ${year}`,
        kind: 'bars',
        categories: moodByTheme(entries, year, spec.month),
        series: MOOD_SERIES,
      };
    case 'weather-year':
      return {
        title: `Moods by weather, ${year}`,
        kind: 'bars',
        categories: moodByWeather(entries, year),
        series: MOOD_SERIES,
      };
    case 'themes-year':
      return {
        title: `Moods by theme, ${year}`,
        kind: 'bars',
        categories: moodByTheme(entries, year, null),
        series: MOOD_SERIES,
      };
    case 'weekdays':
      return {
        title: `Moods by weekday, ${year}`,
        kind: 'bars',
        categories: moodByWeekday(entries, year, null),
        series: MOOD_SERIES,
      };
  }
}
