import { expect, test } from '@playwright/test';

function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test('fetches and saves only today’s weather without counting weather-only days', async ({ page }) => {
  const today = new Date();
  const todayKey = dateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = dateKey(yesterday);
  const entries = {
    [todayKey]: { mood: 'happy', themes: [], tasks: [] },
    [yesterdayKey]: {
      mood: null,
      themes: [],
      tasks: [],
      weather: { condition: 'cloudy', temperatureC: 8.4, location: 'Bucharest, Romania' },
    },
  };
  let forecastRequests = 0;

  await page.addInitScript(({ year, savedEntries }) => {
    if (!localStorage.getItem('mood-tracker-entries')) {
      localStorage.setItem('mood-tracker-selected-year', String(year));
      localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
    }
  }, { year: today.getFullYear(), savedEntries: entries });

  await page.route('https://api.open-meteo.com/v1/forecast**', async route => {
    forecastRequests++;
    const url = new URL(route.request().url());
    expect(url.searchParams.get('start_date')).toBe(todayKey);
    expect(url.searchParams.get('end_date')).toBe(todayKey);
    expect(url.searchParams.get('temperature_unit')).toBe('celsius');
    await route.fulfill({
      json: {
        daily: {
          temperature_2m_mean: [12.34],
          precipitation_sum: [0],
          snowfall_sum: [0],
          sunshine_duration: [20000],
          daylight_duration: [40000],
        },
      },
    });
  });

  await page.goto('/');
  const todayCell = page.locator('.cal td.today');
  await expect(todayCell.locator('.weather-icon')).toHaveCount(1);
  await expect(todayCell.locator('.weather-icon')).toHaveAttribute(
    'aria-label',
    'Show weather details: Sunny, 12 °C · Bucharest, Romania',
  );
  const savedWeatherTrigger = page.getByRole('button', {
    name: 'Show weather details: Cloudy, 8 °C · Bucharest, Romania',
  });
  await expect(savedWeatherTrigger).toHaveCount(1);
  await savedWeatherTrigger.click();
  await expect(page.getByRole('tooltip')).toContainText('Cloudy · 8 °C average');
  await expect(page.getByRole('tooltip')).toContainText('Bucharest, Romania');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  expect(forecastRequests).toBe(1);
  const weatherTrigger = todayCell.locator('.weather-icon');
  await weatherTrigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tooltip')).toContainText('Sunny · 12 °C average');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved[todayKey].weather).toEqual({
    condition: 'sunny',
    temperatureC: 12.3,
    location: 'Bucharest, Romania',
  });
  await todayCell.getByRole('button', { name: /Clear/ }).click();
  await expect(todayCell.locator('.weather-icon')).toHaveCount(1);
  await expect(todayCell.locator('.remove-day')).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await page.reload();
  await expect(page.locator('.cal td.today .weather-icon')).toHaveCount(1);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  expect(forecastRequests).toBe(1);
});

test('persists the weather setting and keeps weather-only days out of logged totals', async ({ page }) => {
  let forecastRequests = 0;
  await page.addInitScript(() => {
    localStorage.setItem('mood-tracker-weather', JSON.stringify({
      enabled: false,
      location: { name: 'Bucharest', country: 'Romania', latitude: 44.43, longitude: 26.1 },
    }));
  });
  await page.route('https://api.open-meteo.com/v1/forecast**', async route => {
    forecastRequests++;
    await route.fulfill({
      json: {
        daily: {
          temperature_2m_mean: [10],
          precipitation_sum: [0],
          snowfall_sum: [0],
          sunshine_duration: [0],
          daylight_duration: [40000],
        },
      },
    });
  });

  await page.goto('/');
  await expect(page.locator('.cal .weather-icon')).toHaveCount(0);
  expect(forecastRequests).toBe(0);
  await page.getByRole('button', { name: 'Open settings' }).click();
  const weatherToggle = page.getByRole('checkbox', { name: 'Include daily weather' });
  await expect(weatherToggle).not.toBeChecked();
  await weatherToggle.check();

  await expect(page.locator('.cal td.today .weather-icon')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close settings' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  expect(forecastRequests).toBe(1);
  const settings = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-weather');
  expect(settings.enabled).toBe(true);
  expect(settings.location.name).toBe('Bucharest');
});

test('searches for and saves a weather location', async ({ page }) => {
  let forecastRequests = 0;
  await page.addInitScript(() => {
    localStorage.setItem('mood-tracker-weather', JSON.stringify({
      enabled: false,
      location: { name: 'Bucharest', country: 'Romania', latitude: 44.43, longitude: 26.1 },
    }));
  });
  await page.route('https://geocoding-api.open-meteo.com/v1/search**', async route => {
    await route.fulfill({
      json: {
        results: [{
          name: 'Paris',
          admin1: 'Ile-de-France',
          country: 'France',
          latitude: 48.8566,
          longitude: 2.3522,
        }],
      },
    });
  });
  await page.route('https://api.open-meteo.com/v1/forecast**', async route => {
    forecastRequests++;
    const url = new URL(route.request().url());
    expect(url.searchParams.get('latitude')).toBe('48.8566');
    expect(url.searchParams.get('longitude')).toBe('2.3522');
    await route.fulfill({
      json: {
        daily: {
          temperature_2m_mean: [16],
          precipitation_sum: [0],
          snowfall_sum: [0],
          sunshine_duration: [30000],
          daylight_duration: [40000],
        },
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Open settings' }).click();
  const search = page.getByLabel('Search for a location');
  await search.fill('Paris');
  await search.press('Enter');
  const place = page.locator('.results button').filter({ hasText: 'Paris' });
  await expect(place).toBeVisible();
  await place.click();
  await expect(page.getByText('Current location: Paris, France')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Include daily weather' }).check();

  await expect(page.locator('.cal td.today .weather-icon')).toHaveAttribute(
    'aria-label',
    'Show weather details: Sunny, 16 °C · Paris, France',
  );
  expect(forecastRequests).toBe(1);
  const settings = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-weather');
  expect(settings.location).toMatchObject({ name: 'Paris', country: 'France' });
});

test.describe('mobile weather tooltip', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('opens weather details on tap and closes on a second tap', async ({ page }) => {
    await page.route('https://api.open-meteo.com/v1/forecast**', async route => {
      await route.fulfill({
        json: {
          daily: {
            temperature_2m_mean: [12],
            precipitation_sum: [0],
            snowfall_sum: [0],
            sunshine_duration: [30000],
            daylight_duration: [40000],
          },
        },
      });
    });
    await page.goto('/');

    const trigger = page.locator('.cal td.today .weather-icon');
    await expect(trigger).toBeVisible();
    await trigger.tap();
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toContainText('Sunny · 12 °C average');
    await expect(tooltip).toContainText('Bucharest, Romania');
    await trigger.tap();
    await expect(tooltip).toHaveCount(0);
  });
});
