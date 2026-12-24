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
const DEFAULT_SETTINGS: WeatherSettings = {
  enabled: true,
  location: { name: 'Bucharest', country: 'Romania', latitude: 44.43, longitude: 26.10 },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isPlace(value: unknown): value is Place {
  if (!isRecord(value)) return false;
  return typeof value['name'] === 'string'
    && (value['country'] === undefined || typeof value['country'] === 'string')
    && (value['admin1'] === undefined || typeof value['admin1'] === 'string')
    && typeof value['latitude'] === 'number' && Number.isFinite(value['latitude'])
    && typeof value['longitude'] === 'number' && Number.isFinite(value['longitude']);
}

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

export function placeLabel(place: Place): string {
  return [place.name, place.country].filter(Boolean).join(', ');
}

function firstNumber(daily: Record<string, unknown>, key: string): number {
  const values = daily[key];
  const value = Array.isArray(values) ? values[0] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function conditionFor(daily: Record<string, unknown>): WeatherCondition {
  if (firstNumber(daily, 'snowfall_sum') >= 0.5) return 'snowy';
  if (firstNumber(daily, 'precipitation_sum') >= 1) return 'rainy';
  const daylight = firstNumber(daily, 'daylight_duration');
  const sunshine = firstNumber(daily, 'sunshine_duration');
  return daylight > 0 && sunshine / daylight >= 0.5 ? 'sunny' : 'cloudy';
}

function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

@Injectable({ providedIn: 'root' })
export class WeatherService {
  readonly settings = signal<WeatherSettings>(loadSettings());

  setEnabled(enabled: boolean): void {
    this.saveSettings({ ...this.settings(), enabled });
  }

  setLocation(location: Place): void {
    this.saveSettings({ ...this.settings(), location });
  }

  async fetchForDay(dayKey: string): Promise<DayWeather | null> {
    const settings = this.settings();
    if (!settings.enabled || dayKey !== dateKey(new Date())) return null;
    const location = settings.location;
    const label = placeLabel(location);
    const params = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      daily: 'temperature_2m_mean,precipitation_sum,snowfall_sum,sunshine_duration,daylight_duration',
      temperature_unit: 'celsius',
      timezone: 'auto',
      start_date: dayKey,
      end_date: dayKey,
    });

    try {
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
        signal: AbortSignal.timeout(8000),
        credentials: 'omit',
      });
      if (!response.ok) return null;

      const payload: unknown = await response.json();
      const daily = isRecord(payload) ? payload['daily'] : undefined;
      if (!isRecord(daily)) return null;
      const temperature = Array.isArray(daily['temperature_2m_mean'])
        ? daily['temperature_2m_mean'][0]
        : undefined;
      if (typeof temperature !== 'number' || !Number.isFinite(temperature)) return null;

      const current = this.settings();
      if (!current.enabled
        || placeLabel(current.location) !== label
        || current.location.latitude !== location.latitude
        || current.location.longitude !== location.longitude) return null;
      return {
        condition: conditionFor(daily),
        temperatureC: Math.round(temperature * 10) / 10,
        location: label,
      };
    } catch {
      return null;
    }
  }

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

  private saveSettings(settings: WeatherSettings): void {
    this.settings.set(settings);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Unable to save weather settings.', error);
    }
  }
}
