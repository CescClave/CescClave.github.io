import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { config } from '../config.js';
import { logger } from './logger.js';
import { login } from './auth.js';
import { buildBookingUrl, sleep } from './utils.js';

mkdirSync(config.browser.screenshotsDir, { recursive: true });

/**
 * Attempts to select and confirm a specific desk on the floor map.
 *
 * DeskDragon renders an interactive SVG/canvas floor plan. Desk elements are
 * typically identified by a data attribute or aria-label containing the desk
 * number. We try several selector strategies in order.
 *
 * If you find the actual selector by opening DevTools on the booking page
 * (press F12, hover a desk, inspect element), update DESK_SELECTORS below.
 */
const DESK_SELECTORS = (deskId) => [
  `[data-desk-id="${deskId}"]`,
  `[data-seat-id="${deskId}"]`,
  `[data-id="${deskId}"]`,
  `[data-desk="${deskId}"]`,
  `[data-name="${deskId}"]`,
  `[aria-label*="${deskId}"]`,
  `[title*="${deskId}"]`,
  // Text-based fallback: an element whose visible text is exactly the desk number
  `text="${deskId}"`,
];

/**
 * Selector for the "Confirm booking" / "Book" submit button.
 * Update if DeskDragon uses different button text.
 */
const CONFIRM_SELECTORS = [
  'button:has-text("Confirm")',
  'button:has-text("Book")',
  'button:has-text("Reserve")',
  'button[type="submit"]',
];

async function screenshot(page, label) {
  const path = `${config.browser.screenshotsDir}/${label}-${Date.now()}.png`;
  await page.screenshot({ path, fullPage: true });
  logger.info('Screenshot saved', { path });
}

/**
 * Tries to click a desk element on the floor map.
 * Returns true if the desk was found and clicked, false otherwise.
 */
async function clickDesk(page, deskId) {
  for (const selector of DESK_SELECTORS(deskId)) {
    try {
      const el = page.locator(selector).first();
      const visible = await el.isVisible({ timeout: 2_000 }).catch(() => false);
      if (visible) {
        logger.info('Found desk element', { deskId, selector });
        await el.click();
        return true;
      }
    } catch {
      // try next selector
    }
  }
  return false;
}

/**
 * Waits for and clicks the booking confirmation button.
 */
async function confirmBooking(page) {
  for (const selector of CONFIRM_SELECTORS) {
    const btn = page.locator(selector).first();
    const visible = await btn.isVisible({ timeout: 3_000 }).catch(() => false);
    if (visible) {
      await btn.click();
      logger.info('Clicked confirm button', { selector });
      return;
    }
  }
  throw new Error('Could not find confirm/book button after selecting desk');
}

/**
 * Checks for a success indicator on the page after submission.
 * Returns true if booking is confirmed.
 */
async function verifySuccess(page) {
  const successIndicators = [
    'text="Booking confirmed"',
    'text="Successfully booked"',
    'text="Reservation confirmed"',
    '[class*="success"]',
    '[class*="confirmed"]',
  ];

  for (const sel of successIndicators) {
    const visible = await page.locator(sel).first().isVisible({ timeout: 5_000 }).catch(() => false);
    if (visible) return true;
  }

  // Fallback: if the URL changed away from /new, treat as success
  if (!page.url().includes('/new')) return true;

  return false;
}

/**
 * Core booking function. Launches a browser, logs in, navigates to the
 * booking form, selects a desk (preferred first, then fallback), and confirms.
 *
 * @param {import('luxon').DateTime} targetDate - The date to book
 * @param {{ debug?: boolean }} options
 * @returns {{ success: boolean, desk?: string, date?: string, reason?: string }}
 */
export async function bookDesk(targetDate, options = {}) {
  const { debug = false } = options;
  const desks = config.booking.preferredDesks;
  const bookingUrl = buildBookingUrl(targetDate);

  logger.info('Starting booking session', {
    date: targetDate.toISODate(),
    desks,
    url: bookingUrl,
  });

  const browser = await chromium.launch({
    headless: !debug,
    // Record network HAR for debugging API endpoints
    ...(debug ? {} : {}),
  });

  const context = await browser.newContext({
    // Capture HAR so you can inspect the actual API calls DeskDragon makes
    recordHar: debug ? { path: `./logs/session-${Date.now()}.har` } : undefined,
  });

  const page = await context.newPage();

  try {
    // --- Step 1: Authenticate ---
    await login(page);

    // --- Step 2: Navigate to booking form ---
    logger.info('Navigating to booking form', { url: bookingUrl });
    await page.goto(bookingUrl, { waitUntil: 'networkidle' });

    // Wait for floor map to render
    await page.waitForTimeout(2_000);

    if (debug) await screenshot(page, 'booking-form-loaded');

    // --- Step 3: Try preferred desks in order ---
    for (const deskId of desks) {
      logger.info('Attempting desk', { deskId });

      const clicked = await clickDesk(page, deskId);
      if (!clicked) {
        logger.warn('Desk element not found or not clickable', { deskId });
        continue;
      }

      await page.waitForTimeout(1_000);
      if (debug) await screenshot(page, `desk-${deskId}-selected`);

      // --- Step 4: Confirm the booking ---
      await confirmBooking(page);
      await page.waitForTimeout(2_000);

      if (debug) await screenshot(page, `desk-${deskId}-confirmed`);

      // --- Step 5: Verify success ---
      const success = await verifySuccess(page);
      if (success) {
        logger.info('Booking confirmed', { deskId, date: targetDate.toISODate() });
        return { success: true, desk: deskId, date: targetDate.toISODate() };
      }

      logger.warn('Booking not confirmed for desk, trying next', { deskId });

      // Navigate back to the booking form and try the next desk
      await page.goto(bookingUrl, { waitUntil: 'networkidle' });
      await page.waitForTimeout(2_000);
    }

    await screenshot(page, 'all-desks-failed');
    return { success: false, reason: `None of the preferred desks could be booked: ${desks.join(', ')}` };
  } catch (err) {
    logger.error('Booking session error', { error: err.message });
    await screenshot(page, 'error').catch(() => {});
    throw err;
  } finally {
    await context.close();
    await browser.close();
  }
}

/**
 * Wraps bookDesk with exponential backoff retry.
 * Retries on any thrown error (network, timeout, unexpected UI state).
 */
export async function bookDeskWithRetry(targetDate, options = {}) {
  const { maxAttempts, initialDelayMs } = config.retry;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await bookDesk(targetDate, options);
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      const delay = initialDelayMs * Math.pow(2, attempt - 1);
      logger.warn(`Attempt ${attempt}/${maxAttempts} failed, retrying in ${delay}ms`, {
        error: err.message,
      });
      await sleep(delay);
    }
  }
}
