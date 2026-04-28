import { DateTime } from 'luxon';
import { config } from '../config.js';

// Luxon weekday: 1=Monday ... 7=Sunday
const DAY_NAME_TO_LUXON = {
  monday: 1, tuesday: 2, wednesday: 3, thursday: 4,
  friday: 5, saturday: 6, sunday: 7,
};

/**
 * Returns the next occurrence of dayName (a full day name string) in the
 * configured timezone, starting from tomorrow onwards.
 */
export function nextOccurrenceOf(dayName) {
  const tz = config.booking.timezone;
  const today = DateTime.now().setZone(tz).startOf('day');
  const targetWeekday = DAY_NAME_TO_LUXON[dayName.toLowerCase()];
  if (!targetWeekday) throw new Error(`Unknown day name: ${dayName}`);

  let candidate = today.plus({ days: 1 });
  while (candidate.weekday !== targetWeekday) {
    candidate = candidate.plus({ days: 1 });
  }
  return candidate;
}

/**
 * Returns the date that is `advanceDays` days after `runDate`, formatted
 * as a DateTime in the configured timezone.
 */
export function targetDateFromRunDate(runDate) {
  return runDate.plus({ days: config.booking.advanceDays });
}

/**
 * Builds the DeskDragon booking URL for a given target date.
 */
export function buildBookingUrl(targetDate) {
  const tz = config.booking.timezone;
  const [startH, startM] = config.booking.workStart.split(':').map(Number);
  const [endH, endM] = config.booking.workEnd.split(':').map(Number);

  const start = targetDate
    .set({ hour: startH, minute: startM, second: 0, millisecond: 0 })
    .toUTC()
    .toISO();

  const end = targetDate
    .set({ hour: endH, minute: endM, second: 0, millisecond: 0 })
    .toUTC()
    .toISO();

  const params = new URLSearchParams({ timezone: tz, start, end });
  return `${config.baseUrl}/home/bookings/new?${params}`;
}

/**
 * Returns the cron expression that fires ADVANCE_DAYS before each targetDay
 * at BOOKING_OPEN_TIME, in the configured timezone.
 *
 * e.g. targetDay=Tuesday, advanceDays=7 → every Tuesday at 00:00
 *      targetDay=Tuesday, advanceDays=3 → every Saturday at 00:00
 */
export function cronForDay(dayName) {
  const luxonDay = DAY_NAME_TO_LUXON[dayName.toLowerCase()];
  if (!luxonDay) throw new Error(`Unknown day name: ${dayName}`);

  const { advanceDays } = config.booking;
  const [hour, minute] = config.scheduler.bookingOpenTime.split(':').map(Number);

  // Map luxon weekday (1=Mon...7=Sun) to cron weekday (0=Sun...6=Sat)
  const luxonToCron = d => (d % 7); // 1→1, 7→0
  const runLuxonDay = ((luxonDay - advanceDays - 1) % 7 + 7) % 7 + 1;
  const cronDay = luxonToCron(runLuxonDay);

  return `${minute} ${hour} * * ${cronDay}`;
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
