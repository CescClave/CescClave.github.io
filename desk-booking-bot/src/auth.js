import { config } from '../config.js';
import { logger } from './logger.js';

const LOGIN_URL = `${config.baseUrl}/login`;

/**
 * Logs in to DeskDragon with email + password.
 *
 * NOTE: If DeskDragon's selectors differ from what's below, update them here.
 * Run with HEADLESS=false and --debug to watch the browser and inspect the DOM.
 */
export async function login(page) {
  logger.info('Navigating to login page', { url: LOGIN_URL });
  await page.goto(LOGIN_URL, { waitUntil: 'networkidle' });

  // Fill email
  const emailField = page.locator(
    'input[type="email"], input[name="email"], input[id="email"], input[placeholder*="email" i]'
  ).first();
  await emailField.waitFor({ timeout: 15_000 });
  await emailField.fill(config.credentials.email);

  // Fill password
  const passwordField = page.locator(
    'input[type="password"], input[name="password"], input[id="password"]'
  ).first();
  await passwordField.fill(config.credentials.password);

  // Submit
  const submitBtn = page.locator(
    'button[type="submit"], input[type="submit"], button:has-text("Log in"), button:has-text("Sign in"), button:has-text("Login")'
  ).first();
  await submitBtn.click();

  // Wait for navigation away from login page
  await page.waitForURL(url => !url.toString().includes('/login'), { timeout: 15_000 });
  logger.info('Login successful');
}
