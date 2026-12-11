import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, ElementRef, HostListener, computed, inject, input, signal } from '@angular/core';

@Component({
  selector: 'app-theme-counts-tooltip',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin],
  templateUrl: './theme-counts-tooltip.html',
  styleUrl: './theme-counts-tooltip.css',
})
export class ThemeCountsTooltip {
  readonly tooltipId = input.required<string>();
  readonly triggerLabel = input.required<string>();
  readonly counts = input<Map<string, number> | null>(null);
  readonly lines = input<readonly string[] | null>(null);
  readonly emptyMessage = input('No themes logged');
  readonly isOpen = signal(false);
  readonly title = computed(() => {
    const lines = this.lines();
    if (lines) return lines.length ? lines.join(' · ') : this.emptyMessage();

    const counts = this.counts();
    if (!counts?.size) return this.emptyMessage();
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => `${name} ${count}`)
      .join(' · ');
  });
  readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  ];

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private lastPointerType: string | null = null;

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
    if (event.detail === 0 || this.lastPointerType === 'touch' || this.lastPointerType === 'pen') {
      this.isOpen.update(open => !open);
    }
    this.lastPointerType = null;
  }

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Node && !this.isTriggerTarget(target)) this.isOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.isOpen.set(false);
  }

  private isTriggerTarget(target: Node): boolean {
    return this.element.nativeElement.contains(target);
  }
}
