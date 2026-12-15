/**
 * NEWSHIVE — Shared Web Push & Netlify Blobs Store Helper
 *
 * Security:
 * - Reads VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT from process.env.
 * - Never logs or returns VAPID_PRIVATE_KEY or raw push endpoints.
 */

import crypto from 'node:crypto';
import webPush from 'web-push';
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'newshive-push';
const NOTIFIED_HISTORY_LIMIT = 500;

export const DEFAULT_PREFERENCES = {
  dailyDigest: true,
  breakingAlerts: true,
  categories: ['india', 'world', 'science', 'technology', 'health', 'environment', 'education']
};

const VALID_PREF_CATEGORIES = new Set([
  'india', 'world', 'science', 'technology', 'health',
  'environment', 'education', 'business', 'politics', 'sports',
  'entertainment', 'artificial-intelligence'
]);

/**
 * Returns a Netlify Blobs store instance (or a provided mock store for tests).
 */
export function getPushStore(overrideStore = null) {
  if (overrideStore) return overrideStore;
  return getStore(STORE_NAME);
}

/**
 * Configures web-push with VAPID credentials from environment variables.
 */
export function getVapidConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:editorial@newshive.app').trim();

  const configured = Boolean(publicKey && privateKey && subject);
  if (configured) {
    webPush.setVapidDetails(subject, publicKey, privateKey);
  }

  return {
    configured,
    publicKey,
    subject
  };
}

/**
 * Validates a browser PushSubscription JSON object.
 */
export function validateSubscription(sub) {
  if (!sub || typeof sub !== 'object') return { ok: false, error: 'Missing subscription object.' };
  const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint.trim() : '';
  if (!/^https:\/\/.+/.test(endpoint)) {
    return { ok: false, error: 'Invalid push subscription endpoint.' };
  }
  const p256dh = sub.keys && typeof sub.keys.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
  const auth = sub.keys && typeof sub.keys.auth === 'string' ? sub.keys.auth.trim() : '';
  if (!p256dh || !auth) {
    return { ok: false, error: 'Missing push encryption keys (p256dh/auth).' };
  }
  return {
    ok: true,
    subscription: {
      endpoint,
      expirationTime: sub.expirationTime ?? null,
      keys: { p256dh, auth }
    }
  };
}

/**
 * Sanitizes user notification preferences.
 */
export function sanitizePreferences(prefs) {
  if (!prefs || typeof prefs !== 'object') {
    return { ...DEFAULT_PREFERENCES, categories: [...DEFAULT_PREFERENCES.categories] };
  }

  const dailyDigest = prefs.dailyDigest !== undefined ? Boolean(prefs.dailyDigest) : true;
  const breakingAlerts = prefs.breakingAlerts !== undefined ? Boolean(prefs.breakingAlerts) : true;

  let categories = DEFAULT_PREF_CATEGORIES_COPY();
  if (Array.isArray(prefs.categories)) {
    const cleaned = prefs.categories
      .map((c) => String(c || '').toLowerCase().trim())
      .filter((c) => VALID_PREF_CATEGORIES.has(c));
    if (cleaned.length > 0) {
      categories = Array.from(new Set(cleaned));
    } else if (prefs.categories.length === 0) {
      categories = [];
    }
  }

  return { dailyDigest, breakingAlerts, categories };
}

function DEFAULT_PREF_CATEGORIES_COPY() {
  return [...DEFAULT_PREFERENCES.categories];
}

/**
 * Deterministic, non-reversible subscription ID from push endpoint.
 */
export function getSubscriptionId(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 32);
}

/**
 * Returns current date string in Asia/Kolkata (IST) as YYYY-MM-DD.
 */
export function getTodayDateIST(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return formatter.format(now); // YYYY-MM-DD
}

/* ==========================================================================
   BLOB CRUD OPERATIONS
   ========================================================================== */

export async function saveSubscriptionRecord(store, subscription, preferences) {
  const id = getSubscriptionId(subscription.endpoint);
  const key = `subs/${id}`;
  const existing = await store.get(key, { type: 'json' }).catch(() => null);
  const nowIso = new Date().toISOString();

  const record = {
    id,
    subscription,
    preferences: sanitizePreferences(preferences),
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
    lastDailyDigestDate: existing?.lastDailyDigestDate || null,
    dailyAlertCounts: existing?.dailyAlertCounts || { date: getTodayDateIST(), count: 0 }
  };

  await store.setJSON(key, record);
  return record;
}

export async function removeSubscriptionRecord(store, endpointOrId) {
  const id = endpointOrId.startsWith('https://')
    ? getSubscriptionId(endpointOrId)
    : String(endpointOrId).replace(/[^a-f0-9]/gi, '').slice(0, 64);

  if (!id) return false;
  await store.delete(`subs/${id}`);
  return true;
}

export async function listAllSubscriptions(store) {
  const listed = await store.list({ prefix: 'subs/' });
  const blobs = Array.isArray(listed?.blobs) ? listed.blobs : [];
  const records = [];

  for (const b of blobs) {
    const rec = await store.get(b.key, { type: 'json' }).catch(() => null);
    if (rec && rec.subscription?.endpoint) {
      records.push(rec);
    }
  }
  return records;
}

export async function getNotifiedHistory(store) {
  const data = await store.get('meta/notified-articles', { type: 'json' }).catch(() => null);
  return {
    ids: Array.isArray(data?.ids) ? data.ids : [],
    urls: Array.isArray(data?.urls) ? data.urls : []
  };
}

export async function saveNotifiedHistory(store, ids, urls) {
  await store.setJSON('meta/notified-articles', {
    ids: ids.slice(-NOTIFIED_HISTORY_LIMIT),
    urls: urls.slice(-NOTIFIED_HISTORY_LIMIT),
    updatedAt: new Date().toISOString()
  });
}

/* ==========================================================================
   WEB PUSH DELIVERY HELPER
   ========================================================================== */

export async function sendPushPayload(store, record, payload, pushImpl = webPush) {
  try {
    await pushImpl.sendNotification(record.subscription, JSON.stringify(payload), {
      TTL: 3600,
      urgency: 'normal'
    });
    return { ok: true };
  } catch (err) {
    const statusCode = err?.statusCode || err?.status || 0;
    // 404 Not Found or 410 Gone means subscription expired/revoked by browser
    if (statusCode === 404 || statusCode === 410) {
      await store.delete(`subs/${record.id}`).catch(() => {});
      return { ok: false, expired: true, statusCode, error: 'Subscription expired and removed.' };
    }
    return { ok: false, expired: false, statusCode, error: err?.message || 'Push delivery failed.' };
  }
}

export function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}
