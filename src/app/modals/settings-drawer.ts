import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { Place, placeLabel, WeatherService } from '../weather';

export interface SettingsDrawerData {
  weatherCounts(month: string): { missing: number; existing: number };
  retrievePastWeather(month: string, overwriteExisting: boolean): Promise<{
    added: number;
    updated: number;
    failed: boolean;
  }>;
  canUndoPastWeather(): boolean;
  undoPastWeather(): void;
}

@Component({
  selector: 'app-settings-drawer',
  templateUrl: './settings-drawer.html',
  styleUrl: './settings-drawer.css',
})
export class SettingsDrawer {
  private readonly dialogRef = inject<DialogRef<void>>(DialogRef);
  private readonly data = inject<SettingsDrawerData>(DIALOG_DATA);
  protected readonly weather = inject(WeatherService);
  protected readonly results = signal<Place[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchMessage = signal('');
  protected readonly searchText = signal('');
  protected readonly placeLabel = placeLabel;
  protected readonly currentMonth = dateKey(new Date()).slice(0, 7);
  protected readonly month = signal(this.currentMonth);
  protected readonly weatherCounts = computed(() => this.data.weatherCounts(this.month()));
  protected readonly missing = computed(() => this.weatherCounts().missing);
  protected readonly existingWeather = computed(() => this.weatherCounts().existing);
  protected readonly overwriteExisting = signal(false);
  protected readonly retrievingPastWeather = signal(false);
  protected readonly pastWeatherResult = signal<{ added: number; updated: number; failed: boolean } | null>(null);
  protected readonly canUndoPastWeather = () => this.data.canUndoPastWeather();

  protected readonly minimumMonth = '2022-01';

  protected updateSearchText(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.searchText.set(event.target.value);
  }

  protected setEnabled(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.weather.setEnabled(event.target.checked);
  }

  protected async search(): Promise<void> {
    const query = this.searchText().trim();
    if (!query || this.searching()) return;
    this.searching.set(true);
    this.searchMessage.set('');
    this.results.set([]);
    try {
      const results = await this.weather.searchPlaces(query);
      this.results.set(results);
      if (!results.length) this.searchMessage.set('No matches found.');
    } catch {
      this.searchMessage.set('Search failed. Please try again.');
    } finally {
      this.searching.set(false);
    }
  }

  protected selectLocation(place: Place): void {
    this.weather.setLocation(place);
    this.results.set([]);
    this.searchMessage.set('');
  }

  protected placeDetails(place: Place): string {
    return [place.admin1, place.country].filter(Boolean).join(', ');
  }

  protected updateMonth(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.month.set(event.target.value);
    this.pastWeatherResult.set(null);
  }

  protected setOverwriteExisting(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.overwriteExisting.set(event.target.checked);
    this.pastWeatherResult.set(null);
  }

  protected async retrievePastWeather(): Promise<void> {
    if (this.retrievingPastWeather() || !this.weather.settings().enabled
      || (this.missing() === 0 && (!this.overwriteExisting() || this.existingWeather() === 0))
      || this.month() < this.minimumMonth) return;
    this.retrievingPastWeather.set(true);
    this.pastWeatherResult.set(null);
    try {
      this.pastWeatherResult.set(await this.data.retrievePastWeather(this.month(), this.overwriteExisting()));
    } catch (error) {
      console.error('Unable to retrieve past weather.', error);
      this.pastWeatherResult.set({ added: 0, updated: 0, failed: true });
    } finally {
      this.retrievingPastWeather.set(false);
    }
  }

  protected undoPastWeather(): void {
    if (!this.data.canUndoPastWeather()) return;
    this.data.undoPastWeather();
    this.pastWeatherResult.set(null);
  }

  protected close(): void {
    this.dialogRef.close();
  }
}

function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
