import 'dotenv/config';
import cron from 'node-cron';
import { DateTime } from 'luxon';
import { config } from '../config.js';
import { logger } from './logger.js';
import { bookDeskWithRetry } from './booking.js';
import { notifyFailure } from './notify.js';
import { cronForDay, sleep, targetDateFromRunDate } from './utils.js';

const args = process.argv.slice(2);
const bookNow = args.includes('--now');
const debugMode = args.includes('--debug');
const dayOverride = args.find(a => a.startsWith('--day='))?.split('=')[1];

/**
 * Polls until the booking window opens (i.e. until the booking attempt
 * returns a result rather than throwing a timeout/not-available error),
 * then returns the result.
 *
 * Starts polling POLL_BEFORE_MINUTES before BOOKING_OPEN_TIME and keeps
 * trying every POLL_INTERVAL_SECONDS until POLL_TIMEOUT_MINUTES elapses.
 */
async function pollUntilWindowOpens(targetDate, options) {
  const { pollIntervalSeconds, pollTimeoutMinutes } = config.scheduler;
  const deadline = Date.now() + pollTimeoutMinutes * 60 * 1000;

  logger.info('Polling for booking window to open', {
    targetDate: targetDate.toISODate(),
    pollIntervalSeconds,
    pollTimeoutMinutes,
  });

  while (Date.now() < deadline) {
    try {
      const result = await bookDeskWithRetry(targetDate, options);
      return result;
    } catch (err) {
      const remaining = Math.round((deadline - Date.now()) / 1000);
      if (remaining <= 0) throw err;
      logger.warn('Booking attempt failed, will retry', {
        error: err.message,
        retryInSeconds: pollIntervalSeconds,
        timeoutInSeconds: remaining,
      });
      await sleep(pollIntervalSeconds * 1000);
    }
  }

  throw new Error(`Booking window did not open within ${pollTimeoutMinutes} minutes`);
}

/**
 * Full booking run for a given day name (e.g. "Tuesday").
 * Determines the correct target date and fires the booking flow.
 */
async function runForDay(dayName) {
  const tz = config.booking.timezone;
  const now = DateTime.now().setZone(tz);

  // When ADVANCE_DAYS=7, today IS the run day, so target = today + 7
  const targetDate = targetDateFromRunDate(now);

  logger.info('Booking run started', {
    dayName,
    runDate: now.toISODate(),
    targetDate: targetDate.toISODate(),
  });

  try {
    const result = await pollUntilWindowOpens(targetDate, { debug: debugMode });

    if (result.success) {
      logger.info('Booking successful', {
        desk: result.desk,
        date: result.date,
      });
    } else {
      logger.error('Booking unsuccessful', { reason: result.reason });
      await notifyFailure({
        date: targetDate.toISODate(),
        desks: config.booking.preferredDesks,
        reason: result.reason,
      });
    }
  } catch (err) {
    logger.error('Booking run failed with error', { error: err.message, stack: err.stack });
    await notifyFailure({
      date: targetDate.toISODate(),
      desks: config.booking.preferredDesks,
      reason: err.message,
    });
  }
}

// ── Immediate mode (--now flag) ───────────────────────────────────────────────
if (bookNow) {
  const dayName = dayOverride || (() => {
    // Default: use the day that is ADVANCE_DAYS from now
    const tz = config.booking.timezone;
    const target = DateTime.now().setZone(tz).plus({ days: config.booking.advanceDays });
    return target.weekdayLong.toLowerCase();
  })();

  logger.info('Running in immediate mode', { dayName, debug: debugMode });
  runForDay(dayName).then(() => process.exit(0)).catch(err => {
    logger.error('Fatal error', { error: err.message });
    process.exit(1);
  });
} else {
  // ── Scheduled mode (default) ──────────────────────────────────────────────
  logger.info('Starting scheduler', {
    targetDays: config.booking.targetDays,
    advanceDays: config.booking.advanceDays,
    bookingOpenTime: config.scheduler.bookingOpenTime,
    timezone: config.booking.timezone,
    pollBeforeMinutes: config.scheduler.pollBeforeMinutes,
  });

  for (const day of config.booking.targetDays) {
    const expression = cronForDay(day);
    logger.info(`Scheduling cron for ${day}`, { expression, timezone: config.booking.timezone });

    cron.schedule(
      expression,
      async () => {
        // Sleep until POLL_BEFORE_MINUTES before open time so we start early
        const earlyStartMs = config.scheduler.pollBeforeMinutes * 60 * 1000;
        if (earlyStartMs > 0) {
          logger.info(`Waiting ${config.scheduler.pollBeforeMinutes}m before polling starts`);
          // The cron already fires at the right time; polling handles the window
        }
        await runForDay(day);
      },
      { timezone: config.booking.timezone }
    );
  }

  logger.info('Scheduler running. Press Ctrl+C to stop.');
}
