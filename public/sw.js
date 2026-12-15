/**
 * NEWSHIVE — Service Worker for Web Push Notifications
 */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'NEWSHIVE | Daily 5',
    body: 'Your five-minute world update is ready.',
    icon: '/icon-192.svg',
    badge: '/icon-192.svg',
    tag: 'newshive-default',
    data: { url: '/#daily5', type: 'daily-digest' }
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: parsed.title || payload.title,
          body: parsed.body || payload.body,
          icon: parsed.icon || '/icon-192.svg',
          badge: parsed.badge || '/icon-192.svg',
          tag: parsed.tag || payload.tag,
          data: parsed.data || payload.data
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      renotify: false,
      requireInteraction: false,
      data: payload.data
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = (data.type === 'news-alert' && data.articleUrl)
    ? data.articleUrl
    : (data.url || '/#daily5');

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

    // If it's an internal NEWSHIVE route (#daily5), focus an existing tab if available
    if (targetUrl.startsWith('/')) {
      const fullTarget = new URL(targetUrl, self.location.origin).href;
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          client.postMessage({ type: 'NEWSHIVE_NAVIGATE', data });
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(fullTarget);
      }
      return;
    }

    // External verified news article URL
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const res = await fetch('/.netlify/functions/subscribe', { method: 'GET' });
      const info = await res.json();
      if (!info?.ok || !info?.vapidPublicKey) return;

      const appServerKey = urlBase64ToUint8Array(info.vapidPublicKey);
      const newSub = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey
      });

      await fetch('/.netlify/functions/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: newSub.toJSON() })
      });
    } catch {
      // Silent fail if user revoked permission or offline
    }
  })());
});

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
