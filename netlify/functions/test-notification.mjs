/**
 * NEWSHIVE — Test Notification Endpoint (/.netlify/functions/test-notification)
 *
 * POST: Sends an immediate Web Push test notification to the requesting subscription.
 */

import {
  getPushStore,
  getVapidConfig,
  validateSubscription,
  getSubscriptionId,
  sendPushPayload,
  jsonResponse
} from './lib/push-store.mjs';

export default async function handler(req) {
  return handleTestNotification(req);
}

export async function handleTestNotification(req, deps = {}) {
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use POST.' }, 405);
  }

  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return jsonResponse({
      ok: false,
      error: 'Web Push VAPID keys are not configured on the server.'
    }, 503);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const check = validateSubscription(body?.subscription);
  if (!check.ok) {
    return jsonResponse({ ok: false, error: check.error }, 400);
  }

  const store = getPushStore(deps.store || null);
  const record = {
    id: getSubscriptionId(check.subscription.endpoint),
    subscription: check.subscription
  };

  const payload = {
    title: 'NEWSHIVE | Test Notification',
    body: 'Push notifications are active on this device. Your Daily 5 arrives at 8:00 AM IST.',
    icon: '/icon-192.svg',
    badge: '/icon-192.svg',
    tag: `newshive-test-${Date.now()}`,
    data: {
      type: 'test',
      url: '/#daily5'
    }
  };

  const result = await sendPushPayload(store, record, payload, deps.webPush);
  if (!result.ok) {
    return jsonResponse({
      ok: false,
      expired: Boolean(result.expired),
      error: result.error
    }, result.expired ? 410 : 502);
  }

  return jsonResponse({ ok: true, delivered: true });
}
