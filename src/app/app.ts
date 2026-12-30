// src/app/app.ts: Main application component
import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import {
  AfterViewInit, Component, ElementRef, HostListener, Injector, afterNextRender, computed, effect, inject, signal,
} from '@angular/core';
import { DayDialog, DayDialogData } from './modals/day-dialog';
import { Footer } from './footer';
import { ImportDialog, ImportDialogData, ImportDialogResult } from './modals/import-dialog';
import { BulkDialog, BulkDialogData, BulkEditResult } from './modals/bulk-dialog';
import { modalConfig } from './modals/modal';
import { Insights } from './insights';
import { MoodFace } from './mood-face';
import { ThemeCountsTooltip } from './theme-counts-tooltip';
import { SettingsDrawer, SettingsDrawerData } from './modals/settings-drawer';
import { SearchDialog, SearchDialogData } from './modals/search-dialog';
import { NO_CRITERIA, SearchCriteria } from './search';
import { Place, WeatherService, placeLabel } from './weather';
import { WeatherTooltip } from './weather-tooltip';
import {
  BulkOutcome, DayEntry, DayWeather, EXPORT_APP_ID, EXPORT_VERSION, ISO_DATE, ImportMode, ImportSummary,
  MAX_TASKS, MAX_THEMES, MAX_YEAR, MIN_YEAR, MOODS, Mood, Task, applyBulkThemes,
  mergeEntries, normalizeEntry, ImportError, MONTHS, ParsedImport, parseImport,
} from './tracker';

const WEEKDAY_HEADERS = [
  { long: 'Monday', short: 'Mon' }, { long: 'Tuesday', short: 'Tue' }, { long: 'Wednesday', short: 'Wed' },
  { long: 'Thursday', short: 'Thu' }, { long: 'Friday', short: 'Fri' }, { long: 'Saturday', short: 'Sat' },
  { long: 'Sunday', short: 'Sun' },
];
/** All saved days share one localStorage key, keyed by ISO date: { "2026-03-14": DayEntry, ... } */
const ENTRIES_KEY = 'mood-tracker-entries';
const YEAR_KEY = 'mood-tracker-selected-year';
const LAST_JSON_EXPORT_KEY = 'mood-tracker-last-json-export';
const CSV_SEPARATOR = ',';
const SHARE_YEAR_PARAM = 'y';
const SHARE_MONTH_PARAM = 'm';
const SHARE_DAY_PARAM = 'd';
const SHARE_SEPARATOR = '_';
const SHARE_URL_WARN_LENGTH = 2000;
const SHARE_URL_LIMIT_LENGTH = 7500;

interface SharedImport {
  parsed: ParsedImport;
  month: number | null;
}

interface PastWeatherUndo {
  previous: DayWeather | undefined;
  applied: DayWeather;
}

/** Add `_`-based URL encoding: 
 * Replace "_" with " " and trim leading/trailing whitespace */
function shareField(value: string): string {
  return value.replace(/_/g, ' ').trim();
}
/** Builds one URL value in the fixed order: date_mood_theme1-4_task1-4. */
function encodeSharedDay(iso: string, entry: DayEntry): string {
  const themes = [...entry.themes];
  while (themes.length < MAX_THEMES) themes.push('');
  const tasks = [...entry.tasks];
  while (tasks.length < MAX_TASKS) tasks.push({ text: '', color: 'default' });
  const fields = [
    iso,
    entry.mood ?? '',
    ...themes.map(shareField),
    ...tasks.map(task => task.text ? `${shareField(task.text)}~${task.color}` : ''),
  ];
  return fields.join(SHARE_SEPARATOR);
}
/** Parses and validates shared URL values using the same import validator as JSON files */
function parseShareParams(params: URLSearchParams): SharedImport {
  const yearParam = params.get(SHARE_YEAR_PARAM);
  const year = yearParam ? Number(yearParam) : null;
  const monthParam = params.get(SHARE_MONTH_PARAM);
  let month: number | null = null;
  if (monthParam !== null) {
    const parsedMonth = Number(monthParam);
    if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
      throw new ImportError('The link contains an invalid month.');
    }
    month = parsedMonth - 1;
  }
  const entries: Record<string, DayEntry> = {};

  for (const value of params.getAll(SHARE_DAY_PARAM)) {
    const fields = value.split(SHARE_SEPARATOR);
    if (fields.length !== 9 && fields.length !== 10) continue;
    const [date, mood] = fields;
    // date0_mood1_theme2_theme3_theme4_theme5_task6_task7_task8_task9
    // split is {0: date, 1: mood, 2-5: themes, 6-9: tasks}
    const tasksStart = 6;
    let iso = date;
    if (/^\d{2}-\d{2}$/.test(date) && year) iso = `${year}-${date}`;
    if (!ISO_DATE.test(iso)) continue;
    if (year && Number(iso.slice(0, 4)) !== year) continue;
    if (month !== null && Number(iso.slice(5, 7)) !== month + 1) continue;

    const themes = fields.slice(2, tasksStart).map(shareField).filter(Boolean);
    const tasks = fields.slice(tasksStart).map(raw => {
      const separator = raw.indexOf('~');
      const text = shareField(separator >= 0 ? raw.slice(0, separator) : raw);
      const color = separator >= 0 ? raw.slice(separator + 1) : 'default';
      return text ? { text, color } : null;
    }).filter((task): task is { text: string; color: string } => task !== null);

    const entry = normalizeEntry({ mood: mood || null, themes, tasks });
    if (entry) entries[iso] = entry;
  }

  if (!Object.keys(entries).length) throw new ImportError('The link contains no valid days.');
  return {
    parsed: parseImport(JSON.stringify({
      appId: EXPORT_APP_ID,
      version: EXPORT_VERSION,
      entries,
    })),
    month,
  };
}
/** Removes all share parameters after the link has been read once. */
function stripShareParams(): void {
  const url = new URL(location.href);
  url.searchParams.delete(SHARE_YEAR_PARAM);
  url.searchParams.delete(SHARE_MONTH_PARAM);
  url.searchParams.delete(SHARE_DAY_PARAM);
  history.replaceState(history.state, '', url);
}

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parse = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
};
const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;
const shortMonth = (m: number) => MONTHS[m].slice(0, 3);
const sameWeather = (a: DayWeather, b: DayWeather) =>
  a.condition === b.condition && a.temperatureC === b.temperatureC && a.location === b.location;

/** Quotes a CSV field and prevents Excel from interpreting labels as formulas. */
function csvCell(value: string): string {
  const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;

/** Whether a day contains user-logged content, excluding automatically fetched weather. */
function hasLoggedData(entry?: DayEntry): boolean {
  return !!entry && (!!entry.mood || entry.themes.length > 0 || entry.tasks.length > 0);
}

/** Builds the one-line status shown after an import completes. */
function importMessage(summary: ImportSummary, mode: ImportMode, skipped: number): string {
  const parts = [`${days(summary.added)} added`];
  if (mode === 'add') {
    parts.push(`${days(summary.unchanged)} already existed and kept`);
  } else if (mode === 'update') {
    parts.push(`${days(summary.replaced)} updated`, 'other logged days kept');
  } else {
    parts.push(`${days(summary.replaced)} replaced`, `${days(summary.removed)} removed (not in the file)`);
  }
  if (skipped) parts.push(`${days(skipped)} invalid and skipped`);
  return `Import finished: ${parts.join(', ')}.`;
}

interface Cell {
  iso: string;
  day: number;
  month: number;
  monthShort: string;
  odd: boolean;
  inYear: boolean;
  weekend: boolean;
  mood: Mood | null;
  themes: string[];
  tasks: Task[];
  weather?: DayWeather;
  filled: boolean; // has a mood, themes or tasks
  title: string; // tooltip with the full (untruncated) text of the day
  first: boolean;
  last: boolean;
}
/** A rendered calendar row is either a month banner or one Monday-to-Sunday week */
interface CalRow { key: string; month?: MonthStat; cells?: Cell[]; }
/** Logged-day and mood totals used by a month's banner and summary controls */
interface MonthStat {
  index: number;
  name: string;
  daysInMonth: number;
  logged: number; // days with something saved
  moods: Record<Mood, number>;
  themes: Map<string, number>;
}

/**
 * Loads and normalizes saved entries, retaining only values with date-shaped ISO keys.
 * Missing, corrupt, or unavailable storage starts the app with an empty store.
 */
function loadEntries(): Record<string, DayEntry> {
  const entries: Record<string, DayEntry> = {};
  try {
    const saved = JSON.parse(localStorage.getItem(ENTRIES_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      for (const [iso, value] of Object.entries(saved)) {
        const entry = normalizeEntry(value);
        if (entry && ISO_DATE.test(iso)) entries[iso] = entry;
      }
    }
  } catch { /* storage unavailable or corrupt: start fresh */ }
  return entries;
}

/** Restore the last selected year, otherwise use the current year */
function initialYearSelected(): number {
  try {
    const saved = Number(localStorage.getItem(YEAR_KEY));
    if (Number.isInteger(saved) && saved >= MIN_YEAR && saved <= MAX_YEAR) return saved;
  } catch { /* ignore */ }
  const current = new Date().getFullYear();
  return Math.min(MAX_YEAR, Math.max(MIN_YEAR, current));
}

/** Loads the last JSON export timestamp and formats it for the export section. */
function loadLastJsonExport(): string | null {
  try {
    const saved = localStorage.getItem(LAST_JSON_EXPORT_KEY);
    if (!saved) return null;
    const date = new Date(saved);
    return Number.isNaN(date.getTime()) ? null : lastJsonExportLabel(date);
  } catch { /* storage unavailable */ }
  return null;
}

function lastJsonExportLabel(date: Date): string {
  const today = new Date();
  const dateDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const daysAgo = Math.floor((todayDay - dateDay) / 86_400_000);
  const dateLabel = date.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
  return `${daysAgo} ${daysAgo === 1 ? 'day' : 'days'} ago on ${dateLabel}`;
}

/** One line with everything saved for a day, used as the cell tooltip */
function describe(entry?: DayEntry): string {
  if (!entry || !hasLoggedData(entry)) return 'Click to add mood, themes and tasks';
  const mood = MOODS.find(m => m.id === entry.mood)?.label;
  return [mood, entry.themes.join(', '), entry.tasks.map(t => t.text).join('; ')]
    .filter(Boolean)
    .join(' · ');
}

/** One-line result shown in the floating bar after a bulk edit */
function bulkMessage(outcome: BulkOutcome, result: BulkEditResult): string {
  const actions: string[] = [];
  if (result.themes.length || result.mode === 'replace') {
    actions.push({
      add: 'themes added',
      replace: 'themes replaced',
      remove: 'themes removed',
    }[result.mode]);
  }
  if (result.mood) {
    const label = MOODS.find(mood => mood.id === result.mood)?.label ?? result.mood;
    actions.push(`mood set to ${label}`);
  }

  let text = outcome.updated ? `Updated ${days(outcome.updated)}` : 'No changes needed';
  if (actions.length && outcome.updated) text += `: ${actions.join(' and ')}`;
  if (outcome.unchanged) text += `; ${days(outcome.unchanged)} already up to date`;
  if (outcome.limited) text += `; ${days(outcome.limited)} reached the ${MAX_THEMES}-theme limit`;
  return text + '.';
}

@Component({
  selector: 'app-root',
  imports: [Footer, Insights, MoodFace, ThemeCountsTooltip, WeatherTooltip],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class App implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  protected readonly weatherService = inject(WeatherService);
  private readonly weatherRequests = new Map<string, Promise<void>>();

  private readonly searchCriteria = signal<SearchCriteria>({ ...NO_CRITERIA });
  readonly highlighted = signal<string | null>(null);
  private highlightTimer?: ReturnType<typeof setTimeout>;
  readonly moods = MOODS;
  readonly maxThemes = MAX_THEMES;
  readonly maxTasks = MAX_TASKS;
  readonly minYear = MIN_YEAR;
  readonly maxYear = MAX_YEAR;
  readonly weekdayHeaders = WEEKDAY_HEADERS;
  readonly shareMonths = MONTHS;
  /** ISO date used to highlight today's cell in the calendar. */
  readonly todayIso = signal(toIso(new Date()));
  /** Currently displayed year; changing it rebuilds the derived calendar signals */
  readonly year = signal(initialYearSelected());
  readonly canGoBack = computed(() => this.year() > MIN_YEAR);
  readonly canGoForward = computed(() => this.year() < MAX_YEAR);
  /** Selected with Ctrl/⌘ + click or Shift + click */
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly selectedCount = computed(() => this.selected().size);
  /** Previous data is retained for one-step undo after a bulk edit. */
  readonly bulkResult = signal<{ message: string; previous: Record<string, DayEntry> } | null>(null);
  private anchor: string | null = null;

  /** Opens global search from the Ctrl/⌘ + K shortcut */
  @HostListener('window:keydown', ['$event'])
  onSearchShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openSearch();
    }
  }

  /** Opens search modal and navigates to a selected result when the dialog closes */
  openSearch(): void {
    if (this.dialog.openDialogs.length) return;
    const ref = this.dialog.open<string, SearchDialogData>(SearchDialog, {
      ...modalConfig<SearchDialogData>({ entries: this.entries(), criteria: this.searchCriteria }),
      autoFocus: '#search-input',
    });
    ref.closed.subscribe(iso => {
      if (iso) this.jumpToDay(iso);
    });
  }

  /** Search result selection switches to the result's year, 
   * then scrolls to and highlights its calendar day */
  private jumpToDay(iso: string): void {
    const year = Number(iso.slice(0, 4));
    if (year !== this.year()) this.year.set(year);
    this.highlighted.set(iso);
    clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => this.highlighted.set(null), 3000);
    afterNextRender(() => {
      const cell = document.getElementById('day-' + iso);
      cell?.focus({ preventScroll: true });
      cell?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, { injector: this.injector });
  }

  /** Single source of truth for all saved days; every write is normalized before updating it */
  private readonly entries = signal<Record<string, DayEntry>>(loadEntries());
  private weatherBackfillUndo = new Map<string, PastWeatherUndo>();
  private weatherBackfillRunning = false;
  /** Read-only view for components that only display saved days. */
  readonly entriesView = this.entries.asReadonly();
  readonly showBackToTop = signal(false);
  readonly importStatus = signal('');
  readonly lastJsonExport = signal(loadLastJsonExport());
  // The shared import is only read once at startup, then cleared after the user imports it or closes the dialog
  readonly sharedImport = signal<SharedImport | null>(null);
  readonly shareVisible = signal(false);
  readonly shareStatus = signal('');
  readonly shareMonth = signal(new Date().getMonth());
  readonly shareUrl = computed(() => {
    const params = new URLSearchParams();
    const year = this.year();
    const month = this.shareMonth();
    params.set(SHARE_YEAR_PARAM, String(year));
    params.set(SHARE_MONTH_PARAM, String(month + 1));
    let found = false;
    for (const [iso, entry] of Object.entries(this.entries()).sort(([a], [b]) => a.localeCompare(b))) {
      if (iso.startsWith(`${year}-${pad(month + 1)}`) && hasLoggedData(entry)) {
        params.append(SHARE_DAY_PARAM, encodeSharedDay(iso, entry));
        found = true;
      }
    }
    if (!found) return '';
    const url = new URL(location.href);
    url.search = params.toString().replace(/\+/g, '%20');
    url.hash = '';
    return url.toString();
  });

  /** Logged days and mood counts for all 12 months */
  readonly months = computed<MonthStat[]>(() => {
    const year = this.year();
    const entries = this.entries();
    return MONTHS.map((name, index) => {
      const daysInMonth = new Date(year, index + 1, 0).getDate();
      const moods: Record<Mood, number> = { angry: 0, sad: 0, neutral: 0, happy: 0 };
      const themes = new Map<string, number>();
      let logged = 0;
      for (let day = 1; day <= daysInMonth; day++) {
        const entry = entries[toIso(new Date(year, index, day))];
        if (!hasLoggedData(entry)) continue;
        logged++;
        if (entry.mood) moods[entry.mood]++;
        for (const theme of entry.themes) themes.set(theme, (themes.get(theme) ?? 0) + 1);
      }
      return { index, name, daysInMonth, logged, moods, themes };
    });
  });
  readonly daysInYear = computed(() => this.months().reduce((sum, m) => sum + m.daysInMonth, 0));
  readonly logged = computed(() => this.months().reduce((sum, m) => sum + m.logged, 0));
  readonly percentLogged = computed(() => (this.logged() / this.daysInYear()) * 100);

  /**
   * The whole year as one continuous list of Monday-to-Sunday weeks. A banner row (month name and
   * logged days) precedes the week that contains the 1st of each month. The first and last week
   * are completed with real days from the neighbouring years, so numbering never has gaps.
   */
  readonly rows = computed<CalRow[]>(() => {
    const year = this.year();
    const months = this.months();
    const entries = this.entries();
    const firstOfYear = new Date(year, 0, 1);
    const lastOfYear = new Date(year, 11, 31);
    const before = (firstOfYear.getDay() + 6) % 7; // days back to the previous Monday
    const after = (7 - lastOfYear.getDay()) % 7; // days forward to the next Sunday
    const daysInYear = Math.round((lastOfYear.getTime() - firstOfYear.getTime()) / 86_400_000) + 1;

    const rows: CalRow[] = [];
    let week: Cell[] = [];
    for (let i = 0; i < before + daysInYear + after; i++) {
      const date = new Date(year, 0, 1 - before + i);
      const iso = toIso(date);
      const inYear = date.getFullYear() === year;
      const entry = inYear ? entries[iso] : undefined; // days of other years stay empty and inactive
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      week.push({
        iso,
        day: date.getDate(),
        month: date.getMonth(),
        monthShort: shortMonth(date.getMonth()),
        odd: date.getMonth() % 2 === 1,
        inYear,
        weekend: isWeekend(date),
        mood: entry?.mood ?? null,
        themes: entry?.themes ?? [],
        tasks: entry?.tasks ?? [],
        weather: entry?.weather,
        filled: hasLoggedData(entry),
        title: inYear ? describe(entry) : '',
        first: inYear && date.getDate() === 1,
        last: inYear && date.getDate() === lastDay,
      });
      if (week.length === 7) {
        const monthStart = week.find(c => c.first);
        if (monthStart) rows.push({ key: 'month-' + monthStart.month, month: months[monthStart.month] });
        rows.push({ key: week[0].iso, cells: week });
        week = [];
      }
    }
    return rows;
  });

  constructor() {
    this.loadSharedFromUrl();
    effect(() => {
      const today = this.todayIso();
      if (this.weatherService.settings().enabled) this.refreshWeather(today);
    });
    // Persist each signal independently so changing the view year does not rewrite day entries.
    effect(() => {
      try {
        localStorage.setItem(ENTRIES_KEY, JSON.stringify(this.entries()));
      } catch { /* ignore */ }
    });
    effect(() => {
      try {
        localStorage.setItem(YEAR_KEY, String(this.year()));
      } catch { /* ignore */ }
    });
  }

  protected onVisibilityChange(): void {
    if (document.visibilityState !== 'visible') return;
    const today = toIso(new Date());
    this.todayIso.set(today);
    if (this.weatherService.settings().enabled) this.refreshWeather(today);
  }

  private refreshWeather(dayKey: string): void {
    const { location } = this.weatherService.settings();
    const requestKey = `${dayKey}:${location.latitude},${location.longitude}`;
    if (this.entries()[dayKey]?.weather?.location === placeLabel(location) || this.weatherRequests.has(requestKey)) return;
    const request = this.loadWeather(dayKey).finally(() => this.weatherRequests.delete(requestKey));
    this.weatherRequests.set(requestKey, request);
  }

  private async loadWeather(dayKey: string): Promise<void> {
    const weather = await this.weatherService.fetchForDay(dayKey);
    const settings = this.weatherService.settings();
    if (!weather || !settings.enabled || weather.location !== placeLabel(settings.location)
      || dayKey !== this.todayIso()) return;
    const entry = this.entries()[dayKey] ?? { mood: null, themes: [], tasks: [] };
    this.saveDay(dayKey, { ...entry, weather });
  }

  protected openSettings(): void {
    this.dialog.open(SettingsDrawer, {
      data: {
        weatherCounts: month => this.pastWeatherCounts(month),
        retrievePastWeather: (month, overwriteExisting) => this.retrievePastWeather(month, overwriteExisting),
        canUndoPastWeather: () => this.weatherBackfillUndo.size > 0,
        undoPastWeather: () => this.undoPastWeather(),
      } satisfies SettingsDrawerData,
      positionStrategy: this.overlay.position().global().left('0').top('0'),
      width: 'min(20rem, 88vw)',
      height: '100%',
      maxWidth: '100vw',
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: 'Settings',
    });
  }

  private pastWeatherDays(month: string): string[] {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
      || month < '2022-01'
      || month > this.todayIso().slice(0, 7)) return [];

    const [year, monthNumber] = month.split('-').map(Number);
    const daysInMonth = new Date(year, monthNumber, 0).getDate();
    const today = this.todayIso();
    const days: string[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const key = toIso(new Date(year, monthNumber - 1, day));
      if (key < today) days.push(key);
    }
    return days;
  }

  private pastWeatherCounts(month: string): { missing: number; existing: number } {
    const days = this.pastWeatherDays(month);
    const entries = this.entries();
    const existing = days.filter(key => !!entries[key]?.weather).length;
    return { missing: days.length - existing, existing };
  }

  private async retrievePastWeather(
    month: string,
    overwriteExisting: boolean,
  ): Promise<{ added: number; updated: number; failed: boolean }> {
    if (this.weatherBackfillRunning) return { added: 0, updated: 0, failed: true };
    const initialSettings = this.weatherService.settings();
    const initialRevision = this.weatherService.revision();
    const days = this.pastWeatherDays(month);
    const entries = this.entries();
    const targets = overwriteExisting ? days : days.filter(key => !entries[key]?.weather);
    if (!initialSettings.enabled || !targets.length) return { added: 0, updated: 0, failed: false };

    this.weatherBackfillRunning = true;
    const allowedDays = new Set(targets);
    const ranges: Array<{ from: string; to: string }> = [];
    for (const key of targets) {
      const lastRange = ranges[ranges.length - 1];
      const nextAfterLast = lastRange ? parse(lastRange.to) : null;
      nextAfterLast?.setDate(nextAfterLast.getDate() + 1);
      if (lastRange && nextAfterLast && toIso(nextAfterLast) === key) {
        lastRange.to = key;
      } else {
        ranges.push({ from: key, to: key });
      }
    }

    const forecasts: Array<[string, DayWeather]> = [];
    let failed = false;
    try {
      for (const range of ranges) {
        try {
          const result = await this.weatherService.fetchHistoricalRange(
            initialSettings.location,
            range.from,
            range.to,
          );
          if (!this.isWeatherSettingsCurrent(initialRevision, initialSettings.location)) {
            return { added: 0, updated: 0, failed: false };
          }
          forecasts.push(...result.filter(([key]) => allowedDays.has(key)));
        } catch (error) {
          console.error('Unable to retrieve a past weather range.', error);
          failed = true;
          break;
        }
      }

      if (!this.isWeatherSettingsCurrent(initialRevision, initialSettings.location)) {
        return { added: 0, updated: 0, failed: false };
      }
      return { ...this.applyPastWeather(forecasts, overwriteExisting), failed };
    } finally {
      this.weatherBackfillRunning = false;
    }
  }

  private isWeatherSettingsCurrent(revision: number, location: Place): boolean {
    const current = this.weatherService.settings();
    return this.weatherService.revision() === revision
      && current.enabled
      && current.location.name === location.name
      && current.location.country === location.country
      && current.location.admin1 === location.admin1
      && current.location.latitude === location.latitude
      && current.location.longitude === location.longitude;
  }

  private applyPastWeather(
    forecasts: Array<[string, DayWeather]>,
    overwriteExisting: boolean,
  ): { added: number; updated: number } {
    const entries = this.entries();
    const changes = forecasts.filter(([key, weather]) => {
      const previous = entries[key]?.weather;
      return !previous || (overwriteExisting && !sameWeather(previous, weather));
    });
    if (!changes.length) return { added: 0, updated: 0 };

    const undo = new Map<string, PastWeatherUndo>();
    for (const [key, applied] of changes) {
      undo.set(key, { previous: entries[key]?.weather, applied });
    }
    this.weatherBackfillUndo = undo;
    this.entries.update(current => {
      const next = { ...current };
      for (const [key, weather] of changes) {
        const existing = next[key] ?? { mood: null, themes: [], tasks: [] };
        next[key] = { ...existing, weather };
      }
      return next;
    });
    return {
      added: changes.filter(([key]) => !entries[key]?.weather).length,
      updated: changes.filter(([key]) => !!entries[key]?.weather).length,
    };
  }

  private undoPastWeather(): void {
    if (!this.weatherBackfillUndo.size) return;
    const undo = this.weatherBackfillUndo;
    this.entries.update(current => {
      const next = { ...current };
      for (const [key, { previous, applied }] of undo) {
        const entry = next[key];
        if (!entry?.weather || !sameWeather(entry.weather, applied)) continue;
        const restored = { ...entry, ...(previous ? { weather: previous } : {}) };
        if (!previous) delete restored.weather;
        const normalized = normalizeEntry(restored);
        if (normalized) next[key] = normalized;
        else delete next[key];
      }
      return next;
    });
    this.weatherBackfillUndo = new Map();
  }

  /** Downloads all saved days as a versioned JSON export. */
  exportJson(): void {
    const data = {
      appId: EXPORT_APP_ID,
      version: EXPORT_VERSION,
      entries: this.entries(),
    };
    this.download(
      this.exportFilename('json'),
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8',
    );
    const exportedAt = new Date();
    this.lastJsonExport.set(lastJsonExportLabel(exportedAt));
    try {
      localStorage.setItem(LAST_JSON_EXPORT_KEY, exportedAt.toISOString());
    } catch (error) {
      console.error('Unable to save the last JSON export date.', error);
    }
  }

  /** Downloads all saved days as a CSV 
   * with one row per date and a separate column for each theme and task. */
  exportCsv(): void {
    const header = [
      'date', 'mood',
      ...Array.from({ length: MAX_THEMES }, (_, i) => `theme_${i + 1}`),
      ...Array.from({ length: MAX_TASKS }, (_, i) => `task_${i + 1}`),
    ];
    const rows = Object.entries(this.entries())
      .filter(([, entry]) => hasLoggedData(entry))
      .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
      .map(([date, entry]) => {
        const themes = Array.from({ length: MAX_THEMES }, (_, i) => entry.themes[i] ?? '');
        const tasks = Array.from({ length: MAX_TASKS }, (_, i) => entry.tasks[i]?.text ?? '');
        return [date, entry.mood ?? '', ...themes, ...tasks];
      });
    const content = [header, ...rows]
      .map(row => row.map(csvCell).join(CSV_SEPARATOR))
      .join('\r\n');

    this.download(this.exportFilename('csv'), content, 'text/csv;charset=utf-8');
  }

  /** Opens the import dialog and merges its validated result into the saved days. */
  openImport(): void {
    const ref = this.dialog.open<ImportDialogResult, null>(ImportDialog, modalConfig<null>(null));
    ref.closed.subscribe(result => {
      if (!result) return;
      this.bulkResult.set(null);
      const summary = mergeEntries(this.entries(), result.years, result.mode);
      this.entries.set(summary.entries);
      this.importStatus.set(importMessage(summary, result.mode, result.skipped));
    });
  }

  /** Reads a shared link once at startup, then removes its parameters from the address bar */
  private loadSharedFromUrl(): void {
    const params = new URLSearchParams(location.search);
    if (!params.has(SHARE_DAY_PARAM)) return;
    try {
      this.sharedImport.set(parseShareParams(params));
    } catch (error) {
      this.importStatus.set(error instanceof ImportError ? error.message : 'The shared link could not be read.');
    }
    stripShareParams();
  }

  /** Opens the existing import dialog with the shared preview instead of a file input */
  private openSharedImport(): void {
    const shared = this.sharedImport();
    if (!shared) return;
    const ref = this.dialog.open<ImportDialogResult, ImportDialogData>(
      ImportDialog,
      modalConfig<ImportDialogData>({ shared: shared.parsed, sharedMonth: shared.month }),
    );
    ref.closed.subscribe(result => {
      if (!result) return;
      this.bulkResult.set(null);
      const summary = mergeEntries(this.entries(), result.years, result.mode, result.sharedMonth);
      this.entries.set(summary.entries);
      this.importStatus.set(importMessage(summary, result.mode, result.skipped));
      this.sharedImport.set(null);
    });
  }

  /** Selects which month to include in a share link. */
  selectShareMonth(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const month = Number(event.target.value);
    if (Number.isInteger(month) && month >= 0 && month < MONTHS.length) {
      this.shareMonth.set(month);
      this.shareStatus.set('');
    }
  }

  /** Shows the current-year URL and attempts to copy it to the clipboard */
  async generateShareLink(): Promise<void> {
    this.shareVisible.set(true);
    if (!this.shareUrl()) {
      this.shareStatus.set(`No logged days found in ${MONTHS[this.shareMonth()]} ${this.year()}.`);
      return;
    }
    await this.copyShareLink();
  }

  async copyShareLink(): Promise<void> {
    const url = this.shareUrl();
    let message: string;
    try {
      await navigator.clipboard.writeText(url);
      message = 'Link copied to the clipboard. Beware where and how you share it, as it contains all your logged days for the selected year.';
    } catch {
      message = 'Could not copy automatically. Select the link below and copy it manually.';
    }
    if (url.length > SHARE_URL_WARN_LENGTH) {
      message += ` Warning: this link has ${url.length} characters and some apps may shorten or truncate it.`;
    }
    if (url.length > SHARE_URL_LIMIT_LENGTH) {
      message += ' This URL is close to common server limits and may not open; use JSON Export/Import for this month instead.';
    }
    this.shareStatus.set(message);
  }

  private exportFilename(extension: 'json' | 'csv'): string {
    const date = new Date();
    return `${EXPORT_APP_ID}_${date.getFullYear()}_${pad(date.getMonth() + 1)}_${pad(date.getDate())}.${extension}`;
  }

  private download(filename: string, content: string, mime: string): void {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url));
  }

  /** Moves the selected year by the requested amount while respecting the supported bounds */
  changeYear(delta: number): void {
    const year = this.year() + delta;
    if (year >= MIN_YEAR && year <= MAX_YEAR && year !== this.year()) {
      this.clearSelection();
      this.year.set(year);
    }
  }

  /** Selects a supported whole year from the year input, restoring the current year if invalid. */
  selectYear(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    const input = event.target;
    const year = input.valueAsNumber;
    if (Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR) {
      if (year !== this.year()) this.clearSelection();
      this.year.set(year);
    } else {
      input.value = String(this.year());
    }
  }

  /** Clicking a day of the selected year opens the dialog where its mood, themes and tasks are edited */
  openDay(cell: Cell): void {
    if (!cell.inYear) return;
    const ref = this.dialog.open<DayEntry, DayDialogData>(
      DayDialog,
      modalConfig<DayDialogData>({ iso: cell.iso, entry: this.entries()[cell.iso] }));
    // The dialog only returns a value when Save is pressed. Cancel, Escape and X return nothing.
    ref.closed.subscribe(result => {
      if (result) this.saveDay(cell.iso, result);
    });
  }

  /** Plain click opens the day. Ctrl/⌘ toggles it; 
   * Shift extends the current range */
  onCellClick(cell: Cell, event: MouseEvent): void {
    if (!cell.inYear) return;
    if (event.shiftKey) return this.selectRange(cell.iso);
    if (event.ctrlKey || event.metaKey) return this.toggleSelected(cell.iso);
    if (this.selected().size) return this.clearSelection();
    this.openDay(cell);
  }
  toggleSelected(iso: string): void {
    this.bulkResult.set(null);
    const next = new Set(this.selected());
    if (next.delete(iso)) {
      // The day was already selected.
    } else {
      next.add(iso);
    }
    this.selected.set(next);
    this.anchor = iso;
  }
  /** Adds every day from the anchor (or clicked day) through the clicked day. */
  selectRange(iso: string): void {
    this.bulkResult.set(null);
    const [from, to] = [this.anchor ?? iso, iso].sort();
    const next = new Set(this.selected());
    for (const date = parse(from); toIso(date) <= to; date.setDate(date.getDate() + 1)) {
      next.add(toIso(date));
    }
    this.selected.set(next);
    this.anchor ??= iso;
  }
  clearSelection(): void {
    this.selected.set(new Set());
    this.anchor = null;
    this.bulkResult.set(null);
  }
  @HostListener('window:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (!event.defaultPrevented && this.dialog.openDialogs.length === 0) this.clearSelection();
  }
  /** Opens the bulk dialog for selected days. Only Apply returns a result. */
  openBulkThemes(): void {
    const count = this.selected().size;
    if (!count) return;
    const ref = this.dialog.open<BulkEditResult, BulkDialogData>(
      BulkDialog, modalConfig<BulkDialogData>({ count }));
    ref.closed.subscribe(result => {
      if (!result) return;
      const previous = this.entries();
      const outcome = applyBulkThemes(previous, [...this.selected()], result.themes, result.mode, result.mood);
      this.entries.set(outcome.entries);
      this.clearSelection();
      this.bulkResult.set({ message: bulkMessage(outcome, result), previous });
    });
  }
  undoBulk(): void {
    const result = this.bulkResult();
    if (!result) return;
    this.entries.set(result.previous);
    this.bulkResult.set(null);
  }
  dismissBulk(): void {
    this.bulkResult.set(null);
  }

  /** Keyboard access: Enter or Space on a focused day opens it, but not on the delete button inside it */
  onCellKey(cell: Cell, event: Event): void {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (event instanceof KeyboardEvent && (event.ctrlKey || event.metaKey)) return this.toggleSelected(cell.iso);
    this.openDay(cell);
  }

  /** Stores user data with existing weather metadata, or retains only weather when cleared. */
  private saveDay(iso: string, value: DayEntry | null): void {
    this.bulkResult.set(null);
    const existingWeather = this.entries()[iso]?.weather;
    const entry = normalizeEntry(value
      ? { ...value, ...(!value.weather && existingWeather ? { weather: existingWeather } : {}) }
      : { weather: existingWeather });
    this.entries.update(all => {
      const next = { ...all };
      if (entry) next[iso] = entry;
      else delete next[iso];
      return next;
    });
  }

  /** Deletes mood, themes and tasks of a day (the X in the calendar cell) */
  remove(iso: string): void {
    this.saveDay(iso, null);
  }

  /** Scrolls so the month banner sits right under the sticky top bar and weekday header */
  goTo(index: number): void {
    const el = document.getElementById('month-' + index);
    if (!el) return;
    const bar = this.host.nativeElement.querySelector<HTMLElement>('.top-bar')?.offsetHeight ?? 0;
    const head = this.host.nativeElement.querySelector<HTMLElement>('.cal thead')?.offsetHeight ?? 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - bar - head, behavior: 'smooth' });
  }

  /**
   * Show back to top arrow.
   * It appears when user is within 1600px from the bottom
   * and scrolls smoothly to the top when clicked
   */
  @HostListener('window:scroll')
  updateBackToTopVisibility(): void {
    const distanceToBottom = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
    this.showBackToTop.set(
      window.scrollY > 0
      && distanceToBottom <= 1600);
  }

  backToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Keeps the sticky weekday header just below the sticky top bar, whatever height it has */
  ngAfterViewInit(): void {
    this.openSharedImport();
    const bar = this.host.nativeElement.querySelector<HTMLElement>('.top-bar');
    if (!bar || typeof ResizeObserver === 'undefined') return;
    new ResizeObserver(() => this.host.nativeElement.style.setProperty('--bar-h', bar.offsetHeight + 'px')).observe(bar);
  }
}
