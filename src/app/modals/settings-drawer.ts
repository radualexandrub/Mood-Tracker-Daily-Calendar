import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { Place, placeLabel, WeatherService } from '../weather';

@Component({
  selector: 'app-settings-drawer',
  templateUrl: './settings-drawer.html',
  styleUrl: './settings-drawer.css',
})
export class SettingsDrawer {
  private readonly dialogRef = inject<DialogRef<void>>(DialogRef);
  protected readonly weather = inject(WeatherService);
  protected readonly results = signal<Place[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchMessage = signal('');
  protected readonly searchText = signal('');
  protected readonly placeLabel = placeLabel;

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

  protected close(): void {
    this.dialogRef.close();
  }
}
