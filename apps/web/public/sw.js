/* Service Worker de neoTRAINING (HU-37).
 *
 * Solo atiende avisos Web Push. NO guarda nada en caché a propósito: la app depende de la sesión
 * (cookies) y de datos en vivo, y un caché de archivos podría servir versiones viejas tras un
 * despliegue. Sin offline, el alcance se mantiene mínimo y fácil de auditar.
 * Alcance: "/" (el archivo se sirve desde la raíz). Sin fetch handler: el navegador hace todo normal.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/** Interpreta el payload sin fallar nunca: JSON válido, o texto plano como mensaje. */
function parsePayload(event) {
  const fallback = { title: 'Neo', body: '', url: '/', tag: undefined, notificationId: undefined };
  if (!event.data) return fallback;
  let raw;
  try {
    raw = event.data.json();
  } catch {
    try {
      raw = { body: event.data.text() };
    } catch {
      return fallback;
    }
  }
  if (!raw || typeof raw !== 'object') return fallback;
  const str = (v, max) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : undefined);
  return {
    title: str(raw.title, 120) || fallback.title,
    body: str(raw.body, 500) || '',
    url: str(raw.url, 500) || '/',
    tag: str(raw.tag, 100),
    notificationId: str(raw.notificationId, 100),
  };
}

/** Solo rutas del mismo origen; cualquier otra cosa lleva a la raíz. */
function safeUrl(value) {
  try {
    const u = new URL(typeof value === 'string' ? value : '/', self.location.origin);
    return u.origin === self.location.origin ? u.pathname + u.search + u.hash : '/';
  } catch {
    return '/';
  }
}

self.addEventListener('push', (event) => {
  const p = parsePayload(event);
  event.waitUntil(
    self.registration.showNotification(p.title, {
      body: p.body,
      icon: '/icon-192.png',
      badge: '/favicon.png',
      tag: p.tag,
      data: { url: safeUrl(p.url), notificationId: p.notificationId },
      lang: 'es',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = safeUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = all.find((c) => new URL(c.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        if ('navigate' in existing) {
          try {
            await existing.navigate(url);
          } catch {
            /* algunos navegadores no permiten navegar; la ventana ya quedó enfocada */
          }
        }
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

/* Re-suscribirse aquí exigiría la clave pública y la sesión de la usuaria, que el worker no tiene.
 * En su lugar avisamos a las ventanas abiertas; la app vuelve a sincronizar su suscripción al abrirse
 * (useSyncPushSubscription). */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
      for (const c of all) c.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
    }),
  );
});
