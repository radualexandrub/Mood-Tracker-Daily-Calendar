import { Component, computed, input } from '@angular/core';
import { ChartCategory, ChartKind } from './insights-data';
import { MoodFace } from './mood-face';
import { MOODS, Mood } from './tracker';
import { ThemeCountsTooltip } from './theme-counts-tooltip';

const PLOT_H = 200;
const TOP = 14;
const LEFT = 40;
const RIGHT = 12;

interface Bar { mood: Mood; value: number; x: number; y: number; width: number; height: number; }
interface Dot { x: number; y: number; }
interface Group { key: string; label: string; tooltipLines: string[]; x: number; cx: number; labelY: number; transform: string | null; bars: Bar[]; }
interface Line { mood: Mood; points: string; dots: Dot[]; }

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
  readonly label = input.required<string>();
  readonly idPrefix = input.required<string>();
  // optional maximum y value for the chart, used to share scales across multiple aligned charts
  readonly yMax = input<number | null>(null);
  // optional compact mode for two-charts layouts
  readonly compact = input(false);

  protected readonly moods = MOODS;
  protected readonly plotH = PLOT_H;
  protected readonly empty = computed(() => this.categories().every(c => c.total === 0));

  protected readonly view = computed(() => {
    const categories = this.categories();
    const n = categories.length;
    const compact = this.compact();
    const slot = Math.min(110, Math.max(compact ? 34 : 56, Math.floor((compact ? 470 : 960) / Math.max(n, 1))));
    const rotate = categories.some(c => c.label.length * 6.2 > slot - 6);
    const width = LEFT + n * slot + RIGHT;
    const height = TOP + PLOT_H + (rotate ? 70 : 34);
    const baseY = TOP + PLOT_H;
    const maximum = Math.max(1, this.yMax() ?? 0, ...categories.flatMap(c => MOODS.map(m => c.counts[m.id])));
    const { top, step } = niceScale(maximum);
    const y = (value: number) => baseY - (value / top) * PLOT_H;
    const barW = (slot * 0.8) / MOODS.length;

    const groups: Group[] = categories.map((c, i) => {
      const x = LEFT + i * slot;
      const cx = x + slot / 2;
      const labelY = baseY + (rotate ? 10 : 16);
      const tooltipLines = [`${c.label}: ${c.days} ${c.days === 1 ? 'day' : 'days'}`,
        ...MOODS.map(m => `${m.label}: ${c.counts[m.id]}`)];
      const bars = MOODS
        .map((m, j) => {
          const value = c.counts[m.id];
          return { mood: m.id, value, x: x + slot * 0.1 + j * barW, y: y(value), width: barW - 2, height: baseY - y(value) };
        })
        .filter(b => b.value > 0);
      return { key: c.key, label: c.label, tooltipLines, x, cx, labelY, transform: rotate ? `rotate(-35 ${cx} ${labelY})` : null, bars };
    });

    const lines: Line[] = MOODS.map(m => {
      const dots = categories.map((c, i) => ({ x: LEFT + i * slot + slot / 2, y: y(c.counts[m.id]) }));
      return { mood: m.id, points: dots.map(d => `${d.x},${d.y}`).join(' '), dots };
    });

    const ticks = Array.from({ length: top / step + 1 }, (_, i) => ({ value: i * step, y: y(i * step) }));
    return { width, height, slot, left: LEFT, right: LEFT + n * slot, plotTop: TOP, rotate, showValues: barW >= 15, ticks, groups, lines };
  });
}
