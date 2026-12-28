import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, WritableSignal, computed, inject, signal } from '@angular/core';
import { yearsWithData } from '../insights-data';
import { MoodFace } from '../mood-face';
import { DayEntry, MOODS, Mood, THEMES } from '../tracker';
import { hasCriteria, highlight, NO_CRITERIA, queryWords, SearchCriteria, searchDays } from '../search';
import { Modal } from './modal';

export interface SearchDialogData {
  entries: Record<string, DayEntry>;
  criteria: WritableSignal<SearchCriteria>;
}

const PAGE_SIZE = 50;

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day)
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

@Component({
  selector: 'app-search-dialog',
  imports: [Modal, MoodFace],
  templateUrl: './search-dialog.html',
  styleUrl: './search-dialog.css',
})
export class SearchDialog {
  private readonly dialogRef = inject<DialogRef<string>>(DialogRef);
  private readonly data = inject<SearchDialogData>(DIALOG_DATA);

  readonly criteria = this.data.criteria;
  readonly moods = MOODS;
  readonly themeOptions = [...new Set([...THEMES, ...Object.values(this.data.entries).flatMap(entry => entry.themes)])];
  readonly years = yearsWithData(this.data.entries);
  readonly filtersOpen = this.criteria().moods.length > 0 || this.criteria().themes.length > 0;

  private readonly limit = signal(PAGE_SIZE);
  readonly active = computed(() => hasCriteria(this.criteria()));
  readonly hits = computed(() => searchDays(this.data.entries, this.criteria()));
  readonly hasMore = computed(() => this.hits().length > this.limit());

  readonly rows = computed(() => {
    const words = queryWords(this.criteria().query);
    return this.hits().slice(0, this.limit()).map(({ iso, entry }) => ({
      iso,
      date: formatDate(iso),
      mood: entry.mood,
      themes: entry.themes.map(theme => highlight(theme, words)),
      tasks: entry.tasks.map(task => ({ color: task.color, parts: highlight(task.text, words) })),
    }));
  });

  readonly moodSummary = computed(() => MOODS
    .map(mood => ({ ...mood, count: this.hits().filter(hit => hit.entry.mood === mood.id).length }))
    .filter(mood => mood.count > 0));

  update(change: Partial<SearchCriteria>): void {
    this.criteria.update(current => ({ ...current, ...change }));
    this.limit.set(PAGE_SIZE);
  }

  toggleMood(mood: Mood): void {
    const moods = this.criteria().moods;
    this.update({ moods: moods.includes(mood) ? moods.filter(item => item !== mood) : [...moods, mood] });
  }

  toggleTheme(theme: string): void {
    const themes = this.criteria().themes;
    this.update({ themes: themes.includes(theme) ? themes.filter(item => item !== theme) : [...themes, theme] });
  }

  setYear(value: string): void {
    this.update({ year: value ? Number(value) : null });
  }

  reset(): void {
    this.update({ ...NO_CRITERIA });
  }

  showMore(): void {
    this.limit.update(limit => limit + PAGE_SIZE);
  }

  open(iso: string): void {
    this.dialogRef.close(iso);
  }

  openFirst(): void {
    const first = this.hits()[0];
    if (first) this.open(first.iso);
  }

  close(): void {
    this.dialogRef.close();
  }
}
