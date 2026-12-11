import { Component, computed, input, signal } from '@angular/core';
import { ChartSpec, INSIGHT_TABS, InsightTab, buildChart } from './insights-data';
import { MoodChart } from './mood-chart';
import { DayEntry, MONTHS } from './tracker';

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
  protected readonly specs = signal<ChartSpec[]>([{ tab: 'overview', month: new Date().getMonth() }]);
  protected readonly charts = computed(() => this.specs().map(spec => buildChart(this.entries(), this.year(), spec)));
  protected readonly active = computed(() => this.specs()[0]);
  protected readonly usesMonth = computed(() => INSIGHT_TABS.find(t => t.id === this.active().tab)?.usesMonth ?? false);

  protected updateSpec(index: number, change: Partial<ChartSpec>): void {
    this.specs.update(specs => specs.map((spec, i) => i === index ? { ...spec, ...change } : spec));
  }

  protected selectTab(tab: InsightTab): void {
    this.updateSpec(0, { tab });
  }

  protected selectMonth(event: Event): void {
    const select = event.target;
    if (select instanceof HTMLSelectElement) this.updateSpec(0, { month: Number(select.value) });
  }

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
