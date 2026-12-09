import { preferencesApi } from './notificationsApi';

/** HU-37: utilidades de Web Push en el navegador. Todo es seguro de llamar donde no hay soporte. */

export type PushPermission = NotificationPermission | 'unsupported';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** iPhone/iPad con Safari que aún no agregó la app a la pantalla de inicio: ahí no hay Web Push. */
export function isIosNotStandalone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent ?? '';
  // iPadOS 13+ se identifica como Mac pero tiene pantalla táctil.
  const isIos = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  if (!isIos) return false;
  const standaloneMedia = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const standaloneLegacy = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standaloneMedia && !standaloneLegacy;
}

export function getPermission(): PushPermission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** La clave pública VAPID viene en base64url; PushManager la pide como bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function hasLocalSubscription(): Promise<boolean> {
  try {
    return (await currentSubscription()) !== null;
  } catch {
    return false;
  }
}

function toBody(sub: PushSubscription) {
  const json = sub.toJSON();
  const keys = json.keys;
  if (!json.endpoint || !keys?.p256dh || !keys.auth) throw new Error('Suscripción de push incompleta');
  return { endpoint: json.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, userAgent: navigator.userAgent.slice(0, 300) };
}

/** Crea (o reutiliza) la suscripción del navegador y la registra en el servidor. El permiso ya debe estar concedido. */
export async function subscribe(publicKey: string): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const sub =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
  await preferencesApi.subscribe(toBody(sub));
}

/** Da de baja este dispositivo en el servidor y en el navegador. */
export async function unsubscribe(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await preferencesApi.unsubscribe(sub.endpoint);
  await sub.unsubscribe();
}

/** Al abrir la app: si ya hay permiso y suscripción local, se vuelve a registrar (upsert idempotente). */
export async function resyncSubscription(): Promise<void> {
  if (!isPushSupported() || getPermission() !== 'granted') return;
  const sub = await currentSubscription();
  if (sub) await preferencesApi.subscribe(toBody(sub));
}
