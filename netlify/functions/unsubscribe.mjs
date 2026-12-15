/**
 * NEWSHIVE — Unsubscribe Endpoint (/.netlify/functions/unsubscribe)
 *
 * POST / DELETE: Removes a push subscription and its preferences from Netlify Blobs.
 */

import {
  getPushStore,
  removeSubscriptionRecord,
  jsonResponse
} from './lib/push-store.mjs';

export default async function handler(req) {
  return handleUnsubscribe(req);
}

export async function handleUnsubscribe(req, overrideStore = null) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use POST or DELETE.' }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const endpointOrId = (body?.endpoint || body?.subscription?.endpoint || body?.subscriptionId || '').trim();
  if (!endpointOrId) {
    return jsonResponse({ ok: false, error: 'Subscription endpoint or ID is required.' }, 400);
  }

  try {
    const store = getPushStore(overrideStore);
    const removed = await removeSubscriptionRecord(store, endpointOrId);
    return jsonResponse({ ok: true, removed });
  } catch {
    return jsonResponse({ ok: false, error: 'Failed to remove subscription.' }, 500);
  }
}
