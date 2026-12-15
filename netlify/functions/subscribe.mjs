/**
 * NEWSHIVE — Subscribe & Preferences Endpoint (/.netlify/functions/subscribe)
 *
 * GET:  Returns { ok: true, configured, vapidPublicKey } (never exposes private key).
 * POST: Validates PushSubscription + preferences and stores them in Netlify Blobs.
 */

import {
  getPushStore,
  getVapidConfig,
  validateSubscription,
  saveSubscriptionRecord,
  jsonResponse
} from './lib/push-store.mjs';

export default async function handler(req) {
  return handleSubscribe(req);
}

export async function handleSubscribe(req, overrideStore = null) {
  const vapid = getVapidConfig();

  if (req.method === 'GET') {
    return jsonResponse({
      ok: true,
      configured: vapid.configured,
      vapidPublicKey: vapid.configured ? vapid.publicKey : null
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use GET or POST.' }, 405);
  }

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

  try {
    const store = getPushStore(overrideStore);
    const record = await saveSubscriptionRecord(store, check.subscription, body?.preferences);
    return jsonResponse({
      ok: true,
      subscriptionId: record.id,
      preferences: record.preferences,
      updatedAt: record.updatedAt
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: 'Failed to persist push subscription.'
    }, 500);
  }
}
