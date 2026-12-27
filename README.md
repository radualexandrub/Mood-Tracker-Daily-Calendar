# Mood Tracker & Daily Calendar

A static Angular app that shows a continuous year calendar where you log, for every day, your mood, up to 4 themes and up to 4 short tasks. Click a day, fill in a dialog, and the calendar cell shows a mood-colored background, a faint emoticon, the themes and the tasks.

There is no backend and no server-side dependency. The build output is plain HTML, CSS and JS, therefore it runs on any static host. Mood data is stored in the browser's `localStorage` and never sent anywhere. The app separately requests the current day's forecast from Open-Meteo.

Built with Angular 20 and Angular CDK (dialog). Node.js version 24.

<br/>

## Features

- **Mood per day**: Angry (red), Sad (orange), Neutral (yellow) or Happy (green). The cell gets a soft tint of that color and a low-opacity emoticon (eyes, eyebrows, mouth) behind the day number.
- **Up to 4 themes per day**: chosen from a predefined list (Work, Clean, Outside, Shopping, ...) and shown in the cell separated by commas.
- **Up to 4 tasks per day**: free text of at most 64 characters, one line per task in the cell. Each task has a text color: default, green or red.
- **Edit in a dialog**: clicking a day (or pressing Enter / Space on it) opens a dialog. Save stores the day; Cancel, Escape and X close it without changes. Saving a day with nothing selected removes it.
- **Bulk edit days**: Ctrl/⌘ + click selects days, Shift + click selects a range. The floating bar lets you add, replace or remove themes and optionally set a mood on all selected days, with Undo.
- **Import from JSON or CSV**: Choose to add/concatenate only new days, update imported days while keeping other logged days, or replace the imported years while deleting logged days missing from the file.
- **Share a month by URL**: Choose a month in the share section to create a shorter link containing its logged moods, themes, tasks and task colors for the currently selected year. The link is copied automatically when browser clipboard access is available, and is also shown for manual copying.
- **Clear a day**: the small X in a calendar cell deletes the mood, themes and tasks of that day.
- **Daily weather**: a small condition icon and tooltip appear for each date with saved weather. Today's forecast is fetched from Open-Meteo and saved as weather metadata in that date's local entry; weather does not count as a logged mood day. The settings drawer lets you disable requests, search for another location, or manually retrieve missing historical weather by month from January 2022 onward.
- **Continuous year calendar**: one scrollable grid of Monday-to-Sunday weeks, with no gaps in the day numbering when a month ends. Months alternate between two slightly different backgrounds, the first and last day of each month carry a small label, and the weekday header stays pinned while you scroll.
- **Month banners**: each month starts with a banner showing how many days are logged and how many days had each mood.
- **Year navigation**: previous / next year buttons. The app remembers your last selected year.
- **Insights**: explore mood trends across the year, by theme for a selected month or the whole year, and by weekday. Weather overview counts saved sunny, cloudy, rainy, snowy and heat days by month; Moods by weather groups the selected year's mood counts by each weather condition. Compare two charts at once with independent chart, year, and month controls; matching chart types share a scale.
- **Dark theme and accent color**: toggles in the footer.
- **Responsive**: works on desktop and mobile.

<br/>

## Running the app

Requires Node.js 24 (any version from 20.19 works). Install the dependencies once:

```bash
npm install
```

Run Development:

```bash
npm start
```

Build:

```bash
npm run build
```

The production build is written to `dist/mood-tracker-calendar/browser`. It uses a relative base path (`<base href="./">`), so it can be served from the root of a domain or from a URL sub-path (e.g. `<site>.com/<app>`).

<br/>

## Automation tests

The Playwright end-to-end tests cover the insights charts, month and year filtering, weekday ordering, comparing chart types and years, responsive comparison layout, mood editing, and weather forecast and historical-backfill behavior (including missing-range requests, retry, undo, and cancellation). The tests use isolated browser contexts with synthetic entries and do not modify your regular browser data.

Install the Playwright Chromium browser once:

```bash
npx playwright install chromium
```

Run the tests:

```bash
npm run test:e2e
```

Playwright starts the Angular development server automatically when it is not already running. To watch the tests in a visible browser, run them headed with one worker:

```bash
npm run test:e2e -- --headed --workers=1
```

<br/>

## How data is stored

Everything is kept in one `localStorage` key, `mood-tracker-entries`, as JSON keyed by date. Days with no data are not stored.

```json
{
  "2026-03-14": {
    "mood": "happy",
    "themes": ["Work", "Cook"],
    "tasks": [
      { "text": "Cooked dinner", "color": "green" },
      { "text": "Didn't go outside", "color": "red" }
    ],
    "weather": { "condition": "sunny", "temperatureC": 8.4, "location": "Bucharest, Romania" }
  }
}
```

Everything that enters the store goes through `normalizeEntry()` in `src/app/tracker.ts`, which drops unknown moods and colors, trims and shortens text, and caps the lists. JSON exports wrap `entries` with an `appId` and `version`; JSON and CSV imports are validated by `parseImport()` and `parseCsvImport()` respectively before they can be merged into the store.

The optional `weather` property is saved with its date, included in JSON exports, and validated when entries are loaded or imported. Weather preferences are stored separately in `localStorage["mood-tracker-weather"]`; the default location is Bucharest, Romania. Open-Meteo's public forecast, historical forecast, and geocoding APIs require no key or account; the app sends the selected coordinates and requested dates, and sends search text only when a location search is submitted. Mood data is never sent. The optional **Past weather** setting retrieves missing past dates for the selected month from Open-Meteo's historical forecast API (available from January 2022). It groups consecutive missing dates into range requests, skips every date with existing weather, preserves existing records, reports partial failures so remaining gaps can be retried, and supports undoing a successful batch. If weather is disabled or the location changes during retrieval, pending results are discarded. Forecasts use Celsius and daily average temperature. Attribution: [Open-Meteo](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Use the **JSON Export** or **CSV Export** buttons below the calendar to download all saved days across all years. JSON exports include the `appId`, format `version`, and date-keyed `entries`. CSV exports use one row per day with the columns `date`, `mood`, `theme_1`–`theme_4`, and `task_1`–`task_4`, so each theme and task can be edited directly in a spreadsheet. CSV imports accept both the current four-task-column format and older files with three task columns, as well as comma-, semicolon-, or tab-separated files and common localized date formats. Ambiguous slash dates are read as day/month/year. CSV tasks use the default color, while JSON preserves task colors. Export filenames include the app ID and the date of download.

<br/>

## Sharing a month's data by URL

Choose a year and month, then use **Share logged days by URL**. The generated link contains only the logged days from that month. Opening the link shows an import preview and lets you either add/concatenate the shared days or overwrite that month. Other months and years are left untouched when overwriting a shared month.

**Privacy Notice:** the URL can contain mood labels, themes and task text, so it should be treated like the data itself. Anyone who receives or sees the link may be able to read it. Messaging apps, chat histories and browser histories may keep or preview the URL. Do not share it publicly or in a messaging app unless you are comfortable sharing every listed day and label. The app removes these share parameters from the browser address bar after it reads the link, but that does not remove copies that may already have been sent or saved.

Sharing one month at a time helps keep links shorter and is useful for moving data between your trusted devices (for example, through a notes app).

<br/>

## App customization at development level

- **Theme colour**: change `--hue-primary` in `src/styles.css`.
- **Mood colors and tint**: change `--mood-angry`, `--mood-sad`, `--mood-neutral`, `--mood-happy`, `--mood-tint` (cell background strength) and `--mood-face-opacity` in `src/styles.css`. The dark theme has its own values.
- **Task text colors**: change `--task-green` and `--task-red` in `src/styles.css`.
- **Themes list**: edit `THEMES` in `src/app/tracker.ts`. Themes already saved on a day stay visible even if you remove them from the list.
- **Bulk theme dialog**: `src/app/modals/bulk-dialog.*`.
- **Limits**: `MAX_TASKS`, `MAX_THEMES`, `TASK_MAX_LENGTH` in `src/app/tracker.ts`.
- **Emoticons**: the eyebrow and mouth paths are in `FACES` in `src/app/mood-face.ts`.

<br/>

## License

Copyright (c) 2026 Radu-Alexandru Bulai

Released under MIT License