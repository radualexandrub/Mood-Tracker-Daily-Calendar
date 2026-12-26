import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, ElementRef, HostListener, computed, inject, input, signal } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCloud, faCloudRain, faSnowflake, faSun } from '@fortawesome/free-solid-svg-icons';
import { DayWeather, WeatherCondition } from './tracker';

const WEATHER_ICONS: Record<WeatherCondition, typeof faSun> = {
  sunny: faSun,
  cloudy: faCloud,
  rainy: faCloudRain,
  snowy: faSnowflake,
  heat: faSun,
};

@Component({
  selector: 'app-weather-tooltip',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, FontAwesomeModule],
  templateUrl: './weather-tooltip.html',
  styleUrl: './weather-tooltip.css',
})
export class WeatherTooltip {
  readonly weather = input.required<DayWeather>();
  readonly dayKey = input.required<string>();
  readonly isOpen = signal(false);
  readonly tooltipId = computed(() => `weather-tooltip-${this.dayKey()}`);
  readonly icon = computed(() => WEATHER_ICONS[this.weather().condition]);
  readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  ];

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private lastPointerType: string | null = null;

  protected description(): string {
    const { condition, temperatureC, location } = this.weather();
    const label = condition[0].toUpperCase() + condition.slice(1);
    return `${label}, ${Math.round(temperatureC)} °C · ${location}`;
  }

  protected conditionLabel(): string {
    const condition = this.weather().condition;
    return condition[0].toUpperCase() + condition.slice(1);
  }

  protected roundedTemperature(): number {
    return Math.round(this.weather().temperatureC);
  }

  onPointerDown(event: PointerEvent): void {
    this.lastPointerType = event.pointerType;
  }

  onPointerEnter(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.isOpen.set(true);
  }

  onPointerLeave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.isOpen.set(false);
  }

  onClick(event: MouseEvent): void {
    event.stopPropagation();
    if (event.detail === 0 || this.lastPointerType === 'touch' || this.lastPointerType === 'pen') {
      this.isOpen.update(open => !open);
    }
    this.lastPointerType = null;
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  }

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Node && !this.element.nativeElement.contains(target)) this.isOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.isOpen.set(false);
  }
}
