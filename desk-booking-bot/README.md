# DeskDragon Booking Bot

Automatically books desk #224 (fallback: #223) on DeskDragon every Tuesday and Thursday, firing the moment the booking window opens.

## How it works

1. A cron job fires at `BOOKING_OPEN_TIME` on the day that is `ADVANCE_DAYS` before each target day
2. The bot launches a headless Chromium browser, logs in with your credentials, and navigates to the booking form
3. It polls every `POLL_INTERVAL_SECONDS` seconds (for up to `POLL_TIMEOUT_MINUTES` minutes) so it catches the window the instant it opens
4. It tries desk #224 first, then #223 as a fallback
5. Booking confirmation emails come from DeskDragon automatically
6. On failure, an optional Slack notification is sent

---

## Setup

### 1. Install dependencies

```bash
cd desk-booking-bot
npm install
npx playwright install chromium
```

### 2. Configure credentials

```bash
cp .env.example .env
```

Edit `.env` and fill in at minimum:

```env
DESKDRAGON_EMAIL=you@company.com
DESKDRAGON_PASSWORD=yourpassword
```

### 3. Find out when the booking window opens

You need to know `ADVANCE_DAYS` and `BOOKING_OPEN_TIME`. To discover this:

1. On a weekday morning, open the DeskDragon booking page
2. Try to book a desk for a day further in the future — keep increasing the date until you hit a "not available yet" error
3. The last date that **works** tells you your advance window
4. Note the time you successfully booked — that's approximately when the window opens

Common values: `ADVANCE_DAYS=7`, `BOOKING_OPEN_TIME=00:00` (midnight)

---

## Running

### As a persistent scheduler (recommended)

```bash
node src/index.js
```

The process stays alive and fires at the right time(s) each week.

### Book immediately (one-shot)

```bash
npm run book
```

Books for the day that is `ADVANCE_DAYS` from today.

### Book immediately for a specific day

```bash
node src/index.js --now --day=tuesday
```

### Debug mode (headful browser + HAR capture)

```bash
HEADLESS=false npm run book:debug
```

Opens a visible browser window so you can watch it interact with DeskDragon. Also saves a `.har` file in `./logs/` that you can inspect in Chrome DevTools to see every API call made — useful for understanding the underlying REST API if you ever want to switch away from browser automation.

---

## Docker (recommended for VPS deployment)

```bash
cp .env.example .env
# edit .env

docker compose up -d
docker compose logs -f
```

Logs are persisted to `./logs/` and screenshots to `./screenshots/` on the host.

---

## Configuration reference

| Variable | Default | Description |
|---|---|---|
| `DESKDRAGON_EMAIL` | *required* | Login email |
| `DESKDRAGON_PASSWORD` | *required* | Login password |
| `TARGET_DAYS` | `Tuesday,Thursday` | Days to book (comma-separated) |
| `PREFERRED_DESKS` | `224,223` | Desk IDs in priority order |
| `WORK_START` | `09:00` | Booking start time (local tz) |
| `WORK_END` | `18:00` | Booking end time (local tz) |
| `TIMEZONE` | `Europe/London` | IANA timezone |
| `ADVANCE_DAYS` | `7` | Days in advance the booking window opens |
| `BOOKING_OPEN_TIME` | `00:00` | Time of day the window opens (local tz) |
| `POLL_BEFORE_MINUTES` | `5` | Start polling this many minutes early |
| `POLL_INTERVAL_SECONDS` | `15` | How often to retry during polling |
| `POLL_TIMEOUT_MINUTES` | `10` | Give up after this long |
| `MAX_RETRY_ATTEMPTS` | `5` | Retries on transient errors |
| `RETRY_INITIAL_DELAY_MS` | `2000` | First backoff delay (doubles each attempt) |
| `HEADLESS` | `true` | Set to `false` to see the browser |
| `SLACK_WEBHOOK_URL` | *(empty)* | Slack incoming webhook for failure alerts |
| `DESKDRAGON_BASE_URL` | `https://deskdragon.com` | Override for custom subdomains |

---

## Updating desk selectors

DeskDragon uses an interactive floor map. The bot tries several strategies to find desk elements:

```
[data-desk-id="224"], [data-seat-id="224"], [data-id="224"],
[aria-label*="224"], [title*="224"], text="224"
```

If none of these work after your first run:

1. Run with `HEADLESS=false npm run book:debug`
2. When the floor map loads, open DevTools (F12)
3. Click "Inspect element" on a desk
4. Find the attribute that uniquely identifies it (e.g. `data-desk-id`)
5. Update the `DESK_SELECTORS` array at the top of `src/booking.js`

---

## Logs

- Console: human-readable with colour
- `./logs/booking-bot.log`: JSON lines for parsing/alerting
- `./screenshots/`: saved on every error and in debug mode
- `./logs/*.har`: network traffic capture (debug mode only)
