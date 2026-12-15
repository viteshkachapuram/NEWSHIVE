/**
 * NEWSHIVE — Scheduled Daily Digest & Push Notification Job
 * Schedule: "30 2 * * *" (02:30 UTC = 8:00 AM IST / Asia/Kolkata)
 *
 * Responsibilities:
 * - Generates and validates today's Daily 5 digest once per IST date (cached in Netlify Blobs).
 * - Sends Web Push notifications to subscribers with dailyDigest enabled.
 * - Prevents duplicate daily notifications via lastDailyDigestDate per subscription.
 * - Cleans up expired (404/410) subscriptions automatically.
 */

import { getDailyDigest } from './api.mjs';
import {
  getPushStore,
  getVapidConfig,
  getTodayDateIST,
  listAllSubscriptions,
  sendPushPayload
} from './lib/push-store.mjs';

export const config = {
  schedule: '30 2 * * *'
};

export default async function handler() {
  const result = await runDailyDigestJob();
  return new Response(JSON.stringify(result), {
    status: result.ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

export async function runDailyDigestJob(deps = {}) {
  const startedAt = Date.now();
  const todayIST = deps.todayIST || getTodayDateIST();
  const store = getPushStore(deps.store || null);
  const vapid = getVapidConfig();

  if (!vapid.configured) {
    console.log('[daily-digest] Skipped: VAPID keys not configured.');
    return { ok: false, error: 'VAPID keys not configured.', date: todayIST };
  }

  // 1. Retrieve or generate & validate today's Daily 5 digest
  const digestBlobKey = `digest/${todayIST}`;
  let digest = await store.get(digestBlobKey, { type: 'json' }).catch(() => null);

  if (!digest || !digest.aiAvailable || !Array.isArray(digest.stories) || digest.stories.length === 0) {
    const digestFn = deps.getDailyDigestFn || getDailyDigest;
    digest = await digestFn({ date: todayIST, language: 'en', refresh: false }, deps.fetchImpl);

    if (!digest || !digest.ok || !digest.aiAvailable || !Array.isArray(digest.stories) || digest.stories.length === 0) {
      console.log(`[daily-digest] Aborted for ${todayIST}: valid digest unavailable.`);
      return {
        ok: false,
        date: todayIST,
        error: digest?.aiError || digest?.error || 'Daily digest could not be validated.'
      };
    }

    await store.setJSON(digestBlobKey, digest);
  }

  // 2. Deliver to eligible subscribers (idempotent per subscription per day)
  const subscriptions = await listAllSubscriptions(store);
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let expired = 0;

  const payload = {
    title: 'Your Daily 5 is Ready!',
    body: "Five important stories, fresh GK facts and today's knowledge challenge are waiting for you.",
    icon: '/icon-192.svg',
    badge: '/icon-192.svg',
    tag: `newshive-daily-${todayIST}`,
    data: {
      type: 'daily-digest',
      date: todayIST,
      url: '/#daily5'
    }
  };

  // Process in small batches to stay well within Netlify function execution limits
  const BATCH_SIZE = 15;
  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const batch = subscriptions.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map(async (rec) => {
      if (rec.preferences?.dailyDigest === false || rec.lastDailyDigestDate === todayIST) {
        skipped += 1;
        return;
      }

      const res = await sendPushPayload(store, rec, payload, deps.webPush);
      if (res.ok) {
        sent += 1;
        rec.lastDailyDigestDate = todayIST;
        rec.updatedAt = new Date().toISOString();
        await store.setJSON(`subs/${rec.id}`, rec).catch(() => {});
      } else if (res.expired) {
        expired += 1;
      } else {
        failed += 1;
      }
    }));
  }

  const durationMs = Date.now() - startedAt;
  console.log(`[daily-digest] date=${todayIST} total=${subscriptions.length} sent=${sent} skipped=${skipped} expired=${expired} failed=${failed} ms=${durationMs}`);

  return {
    ok: true,
    date: todayIST,
    totalSubscribers: subscriptions.length,
    sent,
    skipped,
    expired,
    failed,
    durationMs
  };
}
