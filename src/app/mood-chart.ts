import { Component, computed, input } from '@angular/core';
import { ChartCategory, ChartKind, ChartSeries } from './insights-data';
import { MoodFace } from './mood-face';
import { MOODS } from './tracker';
import { ThemeCountsTooltip } from './theme-counts-tooltip';

const PLOT_H = 200;
const TOP = 14;
const LEFT = 40;
const RIGHT = 12;

interface Bar {
  seriesKey: string;
  seriesType: ChartSeries['type'];
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Dot { x: number; y: number; }
interface Group { key: string; label: string; tooltipLines: string[]; x: number; cx: number; labelY: number; transform: string | null; bars: Bar[]; }
interface Line { series: ChartSeries; points: string; dots: Dot[]; }

const DEFAULT_SERIES: ChartSeries[] = MOODS.map(mood => ({
  key: mood.id,
  label: mood.label,
  type: 'mood',
}));

function niceScale(max: number): { top: number; step: number } {
  const roughStep = max / 5;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(roughStep, 1)));
  const normalized = Math.max(1, roughStep / magnitude);
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  return { top: Math.ceil(max / step) * step, step };
}

@Component({
  selector: 'app-mood-chart',
  imports: [MoodFace, ThemeCountsTooltip],
  templateUrl: './mood-chart.html',
  styleUrl: './mood-chart.css',
})
export class MoodChart {
  readonly categories = input.required<ChartCategory[]>();
  readonly kind = input<ChartKind>('bars');
  readonly series = input<ChartSeries[]>(DEFAULT_SERIES);
  readonly yAxisLabel = input('number of days');
  readonly emptyMessage = input('No moods logged for this period yet.');
  readonly label = input.required<string>();
  readonly idPrefix = input.required<string>();
  // optional maximum y value for the chart, used to share scales across multiple aligned charts
  readonly yMax = input<number | null>(null);
  // optional compact mode for two-charts layouts
  readonly compact = input(false);

  protected readonly moods = MOODS;
  protected readonly plotH = PLOT_H;
  protected readonly empty = computed(() => {
    const series = this.series();
    return this.categories().every(category => series.every(item => !category.counts[item.key]));
  });

  protected readonly view = computed(() => {
    const categories = this.categories();
    const series = this.series();
    const n = categories.length;
    const compact = this.compact();
    const slot = Math.min(110, Math.max(compact ? 34 : 56, Math.floor((compact ? 470 : 960) / Math.max(n, 1))));
    const rotate = categories.some(c => c.label.length * 6.2 > slot - 6);
    const width = LEFT + n * slot + RIGHT;
    const height = TOP + PLOT_H + (rotate ? 70 : 34);
    const baseY = TOP + PLOT_H;
    const maximum = Math.max(1, this.yMax() ?? 0, ...categories.flatMap(c => series.map(item => c.counts[item.key] ?? 0)));
    const { top, step } = niceScale(maximum);
    const y = (value: number) => baseY - (value / top) * PLOT_H;
    const barW = (slot * 0.8) / series.length;

    const groups: Group[] = categories.map((c, i) => {
      const x = LEFT + i * slot;
      const cx = x + slot / 2;
      const labelY = baseY + (rotate ? 10 : 16);
      const tooltipLines = [`${c.label}: ${c.days} ${c.days === 1 ? 'day' : 'days'}`,
        ...series.map(item => `${item.label}: ${c.counts[item.key] ?? 0}`)];
      const bars = series
        .map((item, j) => {
          const value = c.counts[item.key] ?? 0;
          return {
            seriesKey: item.key,
            seriesType: item.type,
            value,
            x: x + slot * 0.1 + j * barW,
            y: y(value),
            width: barW - 2,
            height: baseY - y(value),
          };
        })
        .filter(b => b.value > 0);
      return { key: c.key, label: c.label, tooltipLines, x, cx, labelY, transform: rotate ? `rotate(-35 ${cx} ${labelY})` : null, bars };
    });

    const lines: Line[] = series.map(item => {
      const dots = categories.map((c, i) => ({
        x: LEFT + i * slot + slot / 2,
        y: y(c.counts[item.key] ?? 0),
      }));
      return { series: item, points: dots.map(d => `${d.x},${d.y}`).join(' '), dots };
    });

    const ticks = Array.from({ length: top / step + 1 }, (_, i) => ({ value: i * step, y: y(i * step) }));
    return {
      width,
      height,
      slot,
      left: LEFT,
      right: LEFT + n * slot,
      plotTop: TOP,
      rotate,
      showValues: barW >= 15,
      ticks,
      groups,
      lines,
    };
  });
}
