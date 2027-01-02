import { Component, inject, OnInit } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faGithub } from '@fortawesome/free-brands-svg-icons';
import { faExpand, faMoon, faPaintBrush } from '@fortawesome/free-solid-svg-icons';
import { AppsFromAuthorDialog } from './modals/apps-from-author';
import { modalConfig } from './modals/modal';

@Component({
  selector: 'app-footer',
  imports: [FontAwesomeModule],
  templateUrl: './footer.html',
  styleUrl: './footer.css',
})
export class Footer implements OnInit {
  private readonly dialog = inject(Dialog);
  readonly faGithub = faGithub;
  readonly faMoon = faMoon;
  readonly faExpand = faExpand;
  readonly faPaintBrush = faPaintBrush;
  accentColor = 'hsl(150, 28%, 24%)'; // Default accent color

  getCurrentYear(): number {
    return new Date().getFullYear();
  }

  openAppsFromAuthor(event: MouseEvent): void {
    event.preventDefault();
    this.dialog.open(AppsFromAuthorDialog, {
      ...modalConfig(null),
      backdropClass: 'cdk-overlay-dark-backdrop',
      ariaLabel: 'More apps by Radu-Alexandru',
    });
  }

  ngOnInit(): void {
    const storedTheme = localStorage.getItem('theme');
    const theme = storedTheme === 'dark' ? 'dark' : 'light';

    if (storedTheme !== theme) {
      localStorage.setItem('theme', theme);
    }

    document.documentElement.setAttribute('data-theme', theme);

    const storedAccentColor = localStorage.getItem('mood-tracker-accent-color');
    if (storedAccentColor && /^#[\da-f]{6}$/i.test(storedAccentColor)) {
      this.accentColor = storedAccentColor;
      this.applyAccentColor(storedAccentColor);
    }
  }

  onToggleDarkTheme(): void {
    const theme = localStorage.getItem('theme') === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
  }

  onToggleFullscreen(): void {
    const fullscreenAction = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();

    void fullscreenAction.catch((error: unknown) => {
      console.error('Unable to toggle fullscreen mode.', error);
    });
  }

  onToggleAccentColor(): void {
    document.getElementById('accentColorInput')?.click();
  }

  onChangeAccentColor(colorValueEvent: Event): void {
    const input = colorValueEvent.target;
    if (!(input instanceof HTMLInputElement)) return;

    this.accentColor = input.value;
    localStorage.setItem('mood-tracker-accent-color', this.accentColor);
    this.applyAccentColor(this.accentColor);
  }

  private applyAccentColor(color: string): void {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--primary', color);
    rootStyle.setProperty('--hue-primary', String(this.colorToHue(color)));
  }

  private colorToHue(color: string): number {
    const red = parseInt(color.slice(1, 3), 16) / 255;
    const green = parseInt(color.slice(3, 5), 16) / 255;
    const blue = parseInt(color.slice(5, 7), 16) / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;

    if (delta === 0) return 0;

    let hue: number;
    if (max === red) {
      hue = 60 * (((green - blue) / delta) % 6);
    } else if (max === green) {
      hue = 60 * ((blue - red) / delta + 2);
    } else {
      hue = 60 * ((red - green) / delta + 4);
    }

    return (hue + 360) % 360;
  }
}
