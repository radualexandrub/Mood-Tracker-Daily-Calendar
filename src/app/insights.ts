import { Component, computed, input, signal } from '@angular/core';
import { ChartSpec, INSIGHT_TABS, InsightTab, buildChart, maxCount, yearsWithData } from './insights-data';
import { MoodChart } from './mood-chart';
import { DayEntry, MAX_YEAR, MIN_YEAR, MONTHS } from './tracker';

@Component({
  selector: 'app-insights',
  imports: [MoodChart],
  templateUrl: './insights.html',
  styleUrl: './insights.css',
})
export class Insights {
  readonly entries = input.required<Record<string, DayEntry>>();
  readonly year = input.required<number>();

  protected readonly tabs = INSIGHT_TABS;
  protected readonly months = MONTHS;
  protected readonly specs = signal<ChartSpec[]>([{ tab: 'overview', month: new Date().getMonth(), year: null }]);
  protected readonly comparing = computed(() => this.specs().length > 1);
  protected readonly charts = computed(() =>
    this.specs().map(spec => buildChart(this.entries(), spec.year ?? this.year(), spec)));
  protected readonly years = computed(() =>
    yearsWithData(this.entries(), this.year(), new Date().getFullYear(), this.specs()[1]?.year ?? this.year()));
  protected readonly sharedMax = computed<number | null>(() => {
    const [first, second] = this.charts();
    const [firstSpec, secondSpec] = this.specs();
    return second && firstSpec.tab === secondSpec.tab
      ? Math.max(maxCount(first.categories), maxCount(second.categories))
      : null;
  });
  protected readonly active = computed(() => this.specs()[0]);

  /** Applies a partial update to the chart specification at the given index. */
  protected updateSpec(index: number, change: Partial<ChartSpec>): void {
    this.specs.update(specs => specs.map((spec, i) => i === index ? { ...spec, ...change } : spec));
  }

  /** Returns whether the chart at the given index needs a month selector. */
  protected usesMonth(index: number): boolean {
    return INSIGHT_TABS.find(tab => tab.id === this.specs()[index]?.tab)?.usesMonth ?? false;
  }

  /** Changes the primary chart type selected by the Insights tabs. */
  protected selectTab(tab: InsightTab): void {
    this.updateSpec(0, { tab });
  }

  /** Updates a chart's month when the select value is a valid month index. */
  protected selectMonth(index: number, event: Event): void {
    const month = this.selectedNumber(event);
    if (month !== null && Number.isInteger(month) && month >= 0 && month < MONTHS.length) {
      this.updateSpec(index, { month });
    }
  }

  /** Updates a chart's type when the select value matches a configured insight tab. */
  protected selectChart(index: number, event: Event): void {
    const value = this.selectedValue(event);
    const tab = INSIGHT_TABS.find(item => item.id === value);
    if (tab) this.updateSpec(index, { tab: tab.id });
  }

  /** Pins a chart to a year offered by the available-years selector. */
  protected selectYear(index: number, event: Event): void {
    const year = this.selectedNumber(event);
    if (year !== null && this.years().includes(year)) this.updateSpec(index, { year });
  }

  /** Adds a comparison chart for the previous year, or removes it when already open. */
  protected toggleCompare(): void {
    this.specs.update(specs => specs.length > 1
      ? [specs[0]]
      : [specs[0], { ...specs[0], year: Math.max(MIN_YEAR, this.year() - 1) }]);
  }

  /** Reads a string value from a select event, returning null for other event targets. */
  private selectedValue(event: Event): string | null {
    return event.target instanceof HTMLSelectElement ? event.target.value : null;
  }

  /** Parses a finite numeric value from a select event. */
  private selectedNumber(event: Event): number | null {
    const value = this.selectedValue(event);
    if (value === null || value.trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  /** Moves tab focus and selection with the Left and Right arrow keys. */
  protected onTabKeydown(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + this.tabs.length) % this.tabs.length;
    this.selectTab(this.tabs[next].id);
    (event.currentTarget as HTMLElement).parentElement
      ?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }
}
