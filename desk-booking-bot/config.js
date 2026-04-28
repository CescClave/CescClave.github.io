import 'dotenv/config';

function required(name) {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

function list(name, fallback) {
  return (process.env[name] || fallback).split(',').map(s => s.trim()).filter(Boolean);
}

export const config = {
  credentials: {
    email: required('DESKDRAGON_EMAIL'),
    password: required('DESKDRAGON_PASSWORD'),
  },
  booking: {
    targetDays: list('TARGET_DAYS', 'Tuesday,Thursday'),
    advanceDays: parseInt(process.env.ADVANCE_DAYS || '7', 10),
    preferredDesks: list('PREFERRED_DESKS', '224,223'),
    workStart: process.env.WORK_START || '09:00',
    workEnd: process.env.WORK_END || '18:00',
    timezone: process.env.TIMEZONE || 'Europe/London',
  },
  scheduler: {
    bookingOpenTime: process.env.BOOKING_OPEN_TIME || '00:00',
    pollBeforeMinutes: parseInt(process.env.POLL_BEFORE_MINUTES || '5', 10),
    pollIntervalSeconds: parseInt(process.env.POLL_INTERVAL_SECONDS || '15', 10),
    pollTimeoutMinutes: parseInt(process.env.POLL_TIMEOUT_MINUTES || '10', 10),
  },
  retry: {
    maxAttempts: parseInt(process.env.MAX_RETRY_ATTEMPTS || '5', 10),
    initialDelayMs: parseInt(process.env.RETRY_INITIAL_DELAY_MS || '2000', 10),
  },
  browser: {
    headless: process.env.HEADLESS !== 'false',
    screenshotsDir: process.env.SCREENSHOTS_DIR || './screenshots',
  },
  slack: {
    webhookUrl: process.env.SLACK_WEBHOOK_URL || '',
  },
  baseUrl: process.env.DESKDRAGON_BASE_URL || 'https://deskdragon.com',
};
