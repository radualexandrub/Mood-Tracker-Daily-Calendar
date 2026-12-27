import { expect, test } from '@playwright/test';

function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function datesInRange(from: string, to: string): string[] {
  const dates: string[] = [];
  const date = new Date(`${from}T00:00:00Z`);
  const last = new Date(`${to}T00:00:00Z`);
  while (date <= last) {
    dates.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return dates;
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
  await page.getByRole('heading', { name: /Mood Tracker & Daily Calendar/ }).click();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await savedWeatherTrigger.click();
  await expect(page.getByRole('tooltip')).toBeVisible();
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

test('uses distinct condition colors and identifies extreme heat', async ({ page }) => {
  const today = new Date();
  const entries: Record<string, object> = {};
  const conditions = ['sunny', 'cloudy', 'rainy', 'snowy'] as const;
  conditions.forEach((condition, index) => {
    const day = new Date(today);
    day.setDate(day.getDate() - index - 1);
    entries[dateKey(day)] = {
      mood: null,
      themes: [],
      tasks: [],
      weather: {
        condition,
        temperatureC: 10 + index,
        location: 'Bucharest, Romania',
      },
    };
  });

  await page.addInitScript(({ savedEntries }) => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { savedEntries: entries });
  await page.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({
    json: {
      daily: {
        temperature_2m_mean: [38],
        precipitation_sum: [0],
        snowfall_sum: [0],
        sunshine_duration: [30000],
        daylight_duration: [40000],
      },
    },
  }));

  await page.goto('/');
  const icons = page.locator('button.weather-trigger[data-weather]');
  await expect(icons).toHaveCount(5);
  await expect(page.locator('.cal td.today button.weather-trigger')).toHaveAttribute(
    'data-weather',
    'heat',
  );

  const actualColors = await icons.evaluateAll(elements => Object.fromEntries(
    elements.map(element => [
      element.getAttribute('data-weather'),
      getComputedStyle(element).color,
    ]),
  ));
  const expectedColors = await page.evaluate(() => {
    const resolve = (color: string) => {
      const probe = document.createElement('span');
      probe.style.color = color;
      document.body.append(probe);
      const computed = getComputedStyle(probe).color;
      probe.remove();
      return computed;
    };
    return {
      sunny: resolve('var(--task-yellow)'),
      cloudy: resolve('var(--muted)'),
      rainy: resolve('hsl(210 55% 52%)'),
      snowy: resolve('hsl(195 60% 55%)'),
      heat: resolve('var(--task-red)'),
    };
  });
  expect(actualColors).toEqual(expectedColors);
});

test('retrieves only consecutive missing past-weather ranges and can undo the batch', async ({ page }) => {
  const initialEntries = {
    '2022-01-02': {
      mood: null,
      themes: [],
      tasks: [],
      weather: { condition: 'cloudy', temperatureC: 3, location: 'Saved location' },
    },
    '2022-01-03': { mood: 'happy', themes: ['Work'], tasks: [] },
    '2022-01-04': {
      mood: null,
      themes: [],
      tasks: [],
      weather: { condition: 'rainy', temperatureC: 4, location: 'Saved location' },
    },
  };
  const requestedRanges: Array<[string | null, string | null]> = [];
  await page.addInitScript(({ savedEntries }) => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { savedEntries: initialEntries });

  await page.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({
    json: { daily: { time: [], temperature_2m_mean: [] } },
  }));
  await page.route('https://historical-forecast-api.open-meteo.com/v1/forecast**', async route => {
    const url = new URL(route.request().url());
    const from = url.searchParams.get('start_date');
    const to = url.searchParams.get('end_date');
    requestedRanges.push([from, to]);
    const time = datesInRange(from!, to!);
    await route.fulfill({
      json: {
        daily: {
          time,
          temperature_2m_mean: time.map(() => 10),
          precipitation_sum: time.map(() => 0),
          snowfall_sum: time.map(() => 0),
          sunshine_duration: time.map(() => 30000),
          daylight_duration: time.map(() => 40000),
        },
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Open settings' }).click();
  const month = page.getByLabel('Month to retrieve');
  await month.fill('2022-01');
  await expect(page.getByText(/29 past days without weather/)).toBeVisible();
  await page.getByRole('button', { name: 'Retrieve past weather' }).click();
  await expect(page.getByRole('status')).toContainText('Added weather for 29 days.');
  expect(requestedRanges).toEqual([
    ['2022-01-01', '2022-01-01'],
    ['2022-01-03', '2022-01-03'],
    ['2022-01-05', '2022-01-31'],
  ]);

  let saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved['2022-01-02'].weather).toEqual(initialEntries['2022-01-02'].weather);
  expect(saved['2022-01-04'].weather).toEqual(initialEntries['2022-01-04'].weather);
  expect(saved['2022-01-03']).toMatchObject({ mood: 'happy', themes: ['Work'], weather: { condition: 'sunny' } });
  expect(Object.keys(saved).filter(key => key.startsWith('2022-01-') && saved[key].weather)).toHaveLength(31);

  await page.getByRole('button', { name: 'Undo' }).click();
  saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(Object.keys(saved).filter(key => key.startsWith('2022-01-') && saved[key].weather)).toHaveLength(2);
  expect(saved['2022-01-03']).toEqual(initialEntries['2022-01-03']);
  expect(requestedRanges).toHaveLength(3);
});

test('overwrites a selected month weather while preserving day data and supporting undo', async ({ page }) => {
  const originalWeather = { condition: 'cloudy', temperatureC: 3, location: 'Bucharest, Romania' };
  const initialEntries = {
    '2022-01-02': { mood: null, themes: [], tasks: [], weather: originalWeather },
    '2022-01-03': {
      mood: 'happy',
      themes: ['Work'],
      tasks: [{ text: 'Walk', color: 'green' }],
      weather: originalWeather,
    },
    '2022-01-04': { mood: 'sad', themes: ['Outside'], tasks: [] },
  };
  const requestedRanges: Array<[string | null, string | null]> = [];
  await page.addInitScript(({ savedEntries }) => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { savedEntries: initialEntries });
  await page.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({
    json: { daily: { time: [], temperature_2m_mean: [] } },
  }));
  await page.route('https://historical-forecast-api.open-meteo.com/v1/forecast**', async route => {
    const url = new URL(route.request().url());
    const from = url.searchParams.get('start_date');
    const to = url.searchParams.get('end_date');
    requestedRanges.push([from, to]);
    const time = datesInRange(from!, to!);
    await route.fulfill({
      json: {
        daily: {
          time,
          temperature_2m_mean: time.map(() => 30),
          precipitation_sum: time.map(() => 0),
          snowfall_sum: time.map(() => 0),
          sunshine_duration: time.map(() => 30000),
          daylight_duration: time.map(() => 40000),
        },
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel('Month to retrieve').fill('2022-01');
  await expect(page.getByText(/29 past days without weather/)).toBeVisible();
  await expect(page.getByText(/2 with saved weather/)).toBeVisible();
  await page.getByRole('checkbox', { name: 'Overwrite existing weather for this month' }).check();
  await page.getByRole('button', { name: 'Retrieve and overwrite month' }).click();
  await expect(page.getByRole('status')).toContainText('Added weather for 29 days.');
  await expect(page.getByRole('status')).toContainText('Updated weather for 2 days.');
  expect(requestedRanges).toEqual([['2022-01-01', '2022-01-31']]);

  let saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved['2022-01-02'].weather).toMatchObject({ temperatureC: 30, condition: 'heat' });
  expect(saved['2022-01-03']).toMatchObject({
    mood: 'happy',
    themes: ['Work'],
    tasks: [{ text: 'Walk', color: 'green' }],
    weather: { temperatureC: 30, condition: 'heat' },
  });
  expect(Object.keys(saved).filter(key => key.startsWith('2022-01-') && saved[key].weather)).toHaveLength(31);

  await page.getByRole('button', { name: 'Undo' }).click();
  saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved['2022-01-02'].weather).toEqual(originalWeather);
  expect(saved['2022-01-03']).toEqual(initialEntries['2022-01-03']);
  expect(saved['2022-01-04']).toEqual(initialEntries['2022-01-04']);
  expect(Object.keys(saved).filter(key => key.startsWith('2022-01-') && saved[key].weather)).toHaveLength(2);
});

test('keeps successful ranges on failure and retry requests only remaining gaps', async ({ page }) => {
  const initialEntries = {
    '2022-01-02': {
      mood: null,
      themes: [],
      tasks: [],
      weather: { condition: 'cloudy', temperatureC: 3, location: 'Bucharest, Romania' },
    },
    '2022-01-04': {
      mood: null,
      themes: [],
      tasks: [],
      weather: { condition: 'cloudy', temperatureC: 3, location: 'Bucharest, Romania' },
    },
  };
  const requestedRanges: Array<[string | null, string | null]> = [];
  let failSecondRange = true;
  await page.addInitScript(({ savedEntries }) => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { savedEntries: initialEntries });

  await page.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({
    json: { daily: { time: [], temperature_2m_mean: [] } },
  }));
  await page.route('https://historical-forecast-api.open-meteo.com/v1/forecast**', async route => {
    const url = new URL(route.request().url());
    const range: [string | null, string | null] = [
      url.searchParams.get('start_date'),
      url.searchParams.get('end_date'),
    ];
    requestedRanges.push(range);
    if (failSecondRange && range[0] === '2022-01-03') {
      await route.fulfill({ status: 503, body: 'Unavailable' });
      return;
    }
    const time = datesInRange(range[0]!, range[1]!);
    await route.fulfill({
      json: {
        daily: {
          time,
          temperature_2m_mean: time.map(() => 10),
          precipitation_sum: time.map(() => 0),
          snowfall_sum: time.map(() => 0),
          sunshine_duration: time.map(() => 30000),
          daylight_duration: time.map(() => 40000),
        },
      },
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel('Month to retrieve').fill('2022-01');
  await page.getByRole('button', { name: 'Retrieve past weather' }).click();
  await expect(page.getByRole('status')).toContainText('Added weather for 1 day.');
  await expect(page.getByRole('status')).toContainText('request failed');

  let saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved['2022-01-01'].weather).toBeDefined();
  expect(saved['2022-01-03']).toBeUndefined();
  failSecondRange = false;

  await page.getByRole('button', { name: 'Retrieve past weather' }).click();
  await expect(page.getByRole('status')).toContainText('Added weather for 28 days.');
  expect(requestedRanges).toEqual([
    ['2022-01-01', '2022-01-01'],
    ['2022-01-03', '2022-01-03'],
    ['2022-01-03', '2022-01-03'],
    ['2022-01-05', '2022-01-31'],
  ]);
  saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(Object.keys(saved).filter(key => key.startsWith('2022-01-') && saved[key].weather)).toHaveLength(31);
});

test('discards pending past weather when weather is disabled during retrieval', async ({ page }) => {
  const initialEntries: Record<string, object> = {};
  for (const day of datesInRange('2022-01-01', '2022-01-31')) {
    if (day !== '2022-01-15') {
      initialEntries[day] = {
        mood: null,
        themes: [],
        tasks: [],
        weather: { condition: 'sunny', temperatureC: 10, location: 'Bucharest, Romania' },
      };
    }
  }
  let historicalRequests = 0;
  let releaseHistoricalResponse!: () => void;
  const historicalResponseReleased = new Promise<void>(resolve => {
    releaseHistoricalResponse = resolve;
  });
  await page.addInitScript(({ savedEntries }) => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { savedEntries: initialEntries });
  await page.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({
    json: { daily: { time: [], temperature_2m_mean: [] } },
  }));
  await page.route('https://historical-forecast-api.open-meteo.com/v1/forecast**', async route => {
    historicalRequests++;
    await historicalResponseReleased;
    await route.fulfill({
      json: {
        daily: {
          time: ['2022-01-15'],
          temperature_2m_mean: [10],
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
  await page.getByLabel('Month to retrieve').fill('2022-01');
  await expect(page.getByText(/1 past day without weather/)).toBeVisible();
  await page.getByRole('button', { name: 'Retrieve past weather' }).click();
  await expect(page.getByRole('button', { name: 'Retrieving...' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Include daily weather' }).uncheck();
  releaseHistoricalResponse();

  await expect(page.getByRole('status')).toContainText('No weather data was available');
  await expect(page.getByText(/1 past day without weather/)).toBeVisible();
  expect(historicalRequests).toBe(1);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved['2022-01-15']).toBeUndefined();
});

test('discards pending past weather when the selected location changes', async ({ page }) => {
  const initialEntries: Record<string, object> = {};
  for (const day of datesInRange('2022-01-01', '2022-01-31')) {
    if (day !== '2022-01-15') {
      initialEntries[day] = {
        mood: null,
        themes: [],
        tasks: [],
        weather: { condition: 'sunny', temperatureC: 10, location: 'Bucharest, Romania' },
      };
    }
  }
  let historicalRequests = 0;
  let releaseHistoricalResponse!: () => void;
  const historicalResponseReleased = new Promise<void>(resolve => {
    releaseHistoricalResponse = resolve;
  });
  await page.addInitScript(({ savedEntries }) => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { savedEntries: initialEntries });
  await page.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({
    json: { daily: { time: [], temperature_2m_mean: [] } },
  }));
  await page.route('https://geocoding-api.open-meteo.com/v1/search**', route => route.fulfill({
    json: {
      results: [{
        name: 'Paris',
        country: 'France',
        latitude: 48.8566,
        longitude: 2.3522,
      }],
    },
  }));
  await page.route('https://historical-forecast-api.open-meteo.com/v1/forecast**', async route => {
    historicalRequests++;
    await historicalResponseReleased;
    await route.fulfill({
      json: {
        daily: {
          time: ['2022-01-15'],
          temperature_2m_mean: [10],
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
  await page.getByLabel('Month to retrieve').fill('2022-01');
  await page.getByRole('button', { name: 'Retrieve past weather' }).click();
  await expect(page.getByRole('button', { name: 'Retrieving...' })).toBeVisible();
  await page.getByLabel('Search for a location').fill('Paris');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.locator('.results button').filter({ hasText: 'Paris' }).click();
  releaseHistoricalResponse();

  await expect(page.getByRole('status')).toContainText('No weather data was available');
  await expect(page.getByText(/1 past day without weather/)).toBeVisible();
  expect(historicalRequests).toBe(1);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), 'mood-tracker-entries');
  expect(saved['2022-01-15']).toBeUndefined();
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
