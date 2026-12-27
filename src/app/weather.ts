import { Injectable, signal } from '@angular/core';
import { DayWeather, WeatherCondition } from './tracker';

export interface Place {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

export interface WeatherSettings {
  enabled: boolean;
  location: Place;
}

const SETTINGS_KEY = 'mood-tracker-weather';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const HISTORICAL_FORECAST_URL = 'https://historical-forecast-api.open-meteo.com/v1/forecast';
const DAILY_FIELDS = 'temperature_2m_mean,precipitation_sum,snowfall_sum,sunshine_duration,daylight_duration';
const DEFAULT_SETTINGS: WeatherSettings = {
  enabled: true,
  location: { name: 'Bucharest', country: 'Romania', latitude: 44.43, longitude: 26.10 },
};

/** Returns whether a JSON value is a non-array object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Validates the fields required for a saved Open-Meteo location. */
function isPlace(value: unknown): value is Place {
  if (!isRecord(value)) return false;
  return typeof value['name'] === 'string'
    && (value['country'] === undefined || typeof value['country'] === 'string')
    && (value['admin1'] === undefined || typeof value['admin1'] === 'string')
    && typeof value['latitude'] === 'number' && Number.isFinite(value['latitude'])
    && typeof value['longitude'] === 'number' && Number.isFinite(value['longitude']);
}

/** Loads saved weather preferences, falling back to defaults for invalid or unavailable storage. */
function loadSettings(): WeatherSettings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (isRecord(saved) && typeof saved['enabled'] === 'boolean' && isPlace(saved['location'])) {
      return { enabled: saved['enabled'], location: saved['location'] };
    }
  } catch {
    // Invalid or unavailable storage falls back to the built-in defaults.
  }
  return structuredClone(DEFAULT_SETTINGS);
}

/** Formats a place name and country for display and saved weather entries. */
export function placeLabel(place: Place): string {
  return [place.name, place.country].filter(Boolean).join(', ');
}

/** Reads a finite daily numeric value at an index, using zero when it is absent or invalid. */
function dailyNumber(daily: Record<string, unknown>, key: string, index: number): number {
  const values = daily[key];
  const value = Array.isArray(values) ? values[index] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Derives the simplified condition, prioritizing heat, snow, and rain before sunshine. */
function conditionFor(daily: Record<string, unknown>, index: number, temperatureC: number): WeatherCondition {
  if (temperatureC >= 28) return 'heat'; // average daily temperature above 28 °C is considered a heatwave
  if (dailyNumber(daily, 'snowfall_sum', index) >= 0.5) return 'snowy';
  if (dailyNumber(daily, 'precipitation_sum', index) >= 1) return 'rainy';
  const daylight = dailyNumber(daily, 'daylight_duration', index);
  const sunshine = dailyNumber(daily, 'sunshine_duration', index);
  return daylight > 0 && sunshine / daylight >= 0.5 ? 'sunny' : 'cloudy';
}

/** Converts one daily API result into stored weather, or returns null without a valid temperature. */
function weatherFromDaily(
  daily: Record<string, unknown>,
  index: number,
  place: Place,
): DayWeather | null {
  const temperature = Array.isArray(daily['temperature_2m_mean'])
    ? daily['temperature_2m_mean'][index]
    : undefined;
  if (typeof temperature !== 'number' || !Number.isFinite(temperature)) return null;
  return {
    condition: conditionFor(daily, index, temperature),
    temperatureC: Math.round(temperature * 10) / 10,
    location: placeLabel(place),
  };
}

/** Compares location identity, including coordinates and optional display details. */
function samePlace(a: Place, b: Place): boolean {
  return a.name === b.name
    && a.country === b.country
    && a.admin1 === b.admin1
    && a.latitude === b.latitude
    && a.longitude === b.longitude;
}

/** Formats a local calendar date as the YYYY-MM-DD key used by the APIs and entry store. */
function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

@Injectable({ providedIn: 'root' })
export class WeatherService {
  readonly settings = signal<WeatherSettings>(loadSettings());
  /** Changes whenever preferences are updated, allowing in-flight work to detect stale settings. */
  readonly revision = signal(0);

  /** Enables or disables weather and persists the updated preference. */
  setEnabled(enabled: boolean): void {
    this.saveSettings({ ...this.settings(), enabled });
  }

  /** Saves the selected location; in-flight requests for the previous location become stale. */
  setLocation(location: Place): void {
    this.saveSettings({ ...this.settings(), location });
  }

  /** Fetches today's forecast for the current location; failures leave the planner unchanged. */
  async fetchForDay(dayKey: string): Promise<DayWeather | null> {
    const settings = this.settings();
    if (!settings.enabled || dayKey !== dateKey(new Date())) return null;
    const location = settings.location;

    try {
      const forecasts = await this.fetchRange(FORECAST_URL, location, dayKey, dayKey, dayKey);
      const current = this.settings();
      if (!current.enabled
        || !samePlace(current.location, location)) return null;
      return forecasts[0]?.[1] ?? null;
    } catch {
      return null;
    }
  }

  /** Fetches and parses a date range from Open-Meteo's historical forecast API. */
  async fetchHistoricalRange(place: Place, from: string, to: string): Promise<[string, DayWeather][]> {
    return this.fetchRange(HISTORICAL_FORECAST_URL, place, from, to);
  }

  /** Searches Open-Meteo geocoding for up to five matching places. */
  async searchPlaces(query: string): Promise<Place[]> {
    const params = new URLSearchParams({ name: query, count: '5', language: 'en', format: 'json' });
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
      signal: AbortSignal.timeout(8000),
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`Location search failed (${response.status}).`);
    const payload: unknown = await response.json();
    const results = isRecord(payload) && Array.isArray(payload['results']) ? payload['results'] : [];
    return results.filter(isPlace).map(({ name, country, admin1, latitude, longitude }) => ({
      name,
      ...(country ? { country } : {}),
      ...(admin1 ? { admin1 } : {}),
      latitude,
      longitude,
    }));
  }

  /**
   * Fetches and parses daily weather for a date range.
   * `fallbackDate` supports forecast responses that omit the `time` array for a single day.
   */
  private async fetchRange(
    url: string,
    place: Place,
    from: string,
    to: string,
    fallbackDate?: string,
  ): Promise<[string, DayWeather][]> {
    const params = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      temperature_unit: 'celsius',
      daily: DAILY_FIELDS,
      timezone: 'auto',
      start_date: from,
      end_date: to,
    });
    const response = await fetch(`${url}?${params}`, {
      signal: AbortSignal.timeout(8000),
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`Weather request failed (${response.status}).`);

    const payload: unknown = await response.json();
    const daily = isRecord(payload) ? payload['daily'] : undefined;
    if (!isRecord(daily) || !Array.isArray(daily['temperature_2m_mean'])) {
      throw new Error('Weather response did not contain daily temperatures.');
    }

    const forecasts: [string, DayWeather][] = [];
    const times = Array.isArray(daily['time']) ? daily['time'] : fallbackDate ? [fallbackDate] : null;
    if (!times) throw new Error('Weather response did not contain daily dates.');
    for (let index = 0; index < times.length; index++) {
      const key = times[index];
      const weather = weatherFromDaily(daily, index, place);
      if (typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && weather) {
        forecasts.push([key, weather]);
      }
    }
    return forecasts;
  }

  /** Updates the in-memory preference, advances the revision, and persists it to localStorage. */
  private saveSettings(settings: WeatherSettings): void {
    this.revision.update(revision => revision + 1);
    this.settings.set(settings);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Unable to save weather settings.', error);
    }
  }
}
