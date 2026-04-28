import { config } from '../config.js';
import { logger } from './logger.js';

/**
 * Sends a failure notification to Slack via an incoming webhook.
 * Does nothing if SLACK_WEBHOOK_URL is not set.
 */
export async function notifyFailure({ date, desks, reason }) {
  if (!config.slack.webhookUrl) return;

  const text = [
    `:warning: *DeskDragon booking FAILED*`,
    `Date: ${date}`,
    `Desks tried: ${desks.join(', ')}`,
    `Reason: ${reason}`,
  ].join('\n');

  try {
    const res = await fetch(config.slack.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) logger.warn('Slack notification failed', { status: res.status });
    else logger.info('Slack failure notification sent');
  } catch (err) {
    logger.warn('Could not send Slack notification', { error: err.message });
  }
}
