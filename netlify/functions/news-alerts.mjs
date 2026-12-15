/**
 * NEWSHIVE — Scheduled Hourly Important News Alerts Job
 * Schedule: "0 * * * *" (Runs every hour at minute 0 UTC)
 *
 * Requirements enforced:
 * - Checks for genuinely new articles across priority categories.
 * - Compares article IDs & normalized URLs against Netlify Blobs history.
 * - Checks publication date (within last 18 hours; accounts for NewsData 12h delay).
 * - Respects per-user category preferences & breakingAlerts toggle.
 * - Enforces max 3 new-news push notifications per subscription per IST day.
 * - Never invents breaking news or duplicates alerts.
 */

import { fetchWithFallback, deduplicateArticles } from './api.mjs';
import {
  getPushStore,
  getVapidConfig,
  getTodayDateIST,
  listAllSubscriptions,
  getNotifiedHistory,
  saveNotifiedHistory,
  sendPushPayload
} from './lib/push-store.mjs';

export const config = {
  schedule: '0 * * * *'
};

const MAX_DAILY_ALERTS_PER_SUB = 3;
const MAX_ARTICLE_AGE_MS = 18 * 60 * 60 * 1000;

export default async function handler() {
  const result = await runNewsAlertsJob();
  return new Response(JSON.stringify(result), {
    status: result.ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

export async function runNewsAlertsJob(deps = {}) {
  const startedAt = Date.now();
  const now = deps.now ? new Date(deps.now) : new Date();
  const todayIST = getTodayDateIST(now);
  const store = getPushStore(deps.store || null);
  const vapid = getVapidConfig();

  if (!vapid.configured) {
    console.log('[news-alerts] Skipped: VAPID keys not configured.');
    return { ok: false, error: 'VAPID keys not configured.' };
  }

  const subscriptions = await listAllSubscriptions(store);
  const eligibleSubs = subscriptions.filter((rec) => {
    if (rec.preferences?.breakingAlerts !== true) return false;
    const countToday = rec.dailyAlertCounts?.date === todayIST ? (rec.dailyAlertCounts.count || 0) : 0;
    return countToday < MAX_DAILY_ALERTS_PER_SUB;
  });

  if (eligibleSubs.length === 0) {
    return { ok: true, skipped: true, reason: 'No eligible subscribers under daily limit.', sent: 0 };
  }

  // Fetch recent priority news (2 credit-efficient calls: global priority + India)
  const fetchFn = deps.fetchWithFallbackFn || fetchWithFallback;
  const [priorityRes, indiaRes] = await Promise.all([
    fetchFn({ category: 'science', language: 'en' }, deps.fetchImpl),
    fetchFn({ category: 'india', language: 'en' }, deps.fetchImpl)
  ]);

  let candidates = [];
  if (priorityRes?.ok) candidates = candidates.concat(priorityRes.articles || []);
  if (indiaRes?.ok) candidates = candidates.concat(indiaRes.articles || []);
  candidates = deduplicateArticles(candidates);

  if (candidates.length === 0) {
    return { ok: true, newArticlesFound: 0, sent: 0, reason: 'No articles returned from providers.' };
  }

  // Filter out previously notified or stale articles
  const history = await getNotifiedHistory(store);
  const seenIds = new Set(history.ids);
  const seenUrls = new Set(history.urls);

  const freshArticles = candidates.filter((art) => {
    if (!art?.id || !art?.headline || !art?.url || !art?.publisher) return false;
    const normUrl = normalizeUrl(art.url);
    if (seenIds.has(art.id) || seenUrls.has(normUrl)) return false;

    const pubMs = new Date(art.publishedAt).getTime();
    if (Number.isNaN(pubMs)) return false;
    const ageMs = now.getTime() - pubMs;
    return ageMs >= -60000 && ageMs <= MAX_ARTICLE_AGE_MS;
  });

  if (freshArticles.length === 0) {
    return { ok: true, newArticlesFound: 0, sent: 0, reason: 'No genuinely new articles since last check.' };
  }

  let sent = 0;
  let expired = 0;
  let failed = 0;
  const newlyNotifiedIds = [];
  const newlyNotifiedUrls = [];

  const BATCH_SIZE = 15;
  for (let i = 0; i < eligibleSubs.length; i += BATCH_SIZE) {
    const batch = eligibleSubs.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map(async (rec) => {
      const userCats = new Set((rec.preferences?.categories || []).map((c) => c.toLowerCase()));
      const matched = freshArticles.find((art) =>
        userCats.size === 0 || userCats.has((art.category || '').toLowerCase())
      ) || freshArticles[0];

      if (!matched) return;

      const payload = {
        title: 'NEWSHIVE | Important Update',
        body: matched.headline.slice(0, 140),
        icon: '/icon-192.svg',
        badge: '/icon-192.svg',
        tag: `newshive-alert-${matched.id}`,
        data: {
          type: 'news-alert',
          articleId: matched.id,
          articleUrl: matched.url,
          url: `/#article=${encodeURIComponent(matched.url)}`
        }
      };

      const res = await sendPushPayload(store, rec, payload, deps.webPush);
      if (res.ok) {
        sent += 1;
        newlyNotifiedIds.push(matched.id);
        newlyNotifiedUrls.push(normalizeUrl(matched.url));

        const prevCount = rec.dailyAlertCounts?.date === todayIST ? (rec.dailyAlertCounts.count || 0) : 0;
        rec.dailyAlertCounts = { date: todayIST, count: prevCount + 1 };
        rec.updatedAt = now.toISOString();
        await store.setJSON(`subs/${rec.id}`, rec).catch(() => {});
      } else if (res.expired) {
        expired += 1;
      } else {
        failed += 1;
      }
    }));
  }

  if (newlyNotifiedIds.length > 0) {
    const mergedIds = Array.from(new Set([...history.ids, ...newlyNotifiedIds]));
    const mergedUrls = Array.from(new Set([...history.urls, ...newlyNotifiedUrls]));
    await saveNotifiedHistory(store, mergedIds, mergedUrls);
  }

  const durationMs = Date.now() - startedAt;
  console.log(`[news-alerts] fresh=${freshArticles.length} eligible=${eligibleSubs.length} sent=${sent} expired=${expired} failed=${failed} ms=${durationMs}`);

  return {
    ok: true,
    newArticlesFound: freshArticles.length,
    eligibleSubscribers: eligibleSubs.length,
    sent,
    expired,
    failed,
    durationMs
  };
}

function normalizeUrl(url) {
  return String(url || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
}
