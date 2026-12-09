import { useEffect } from 'react';
import { resyncSubscription } from './push';

/** HU-37: una vez por apertura de la app (y si el service worker avisa que cambió la suscripción) re-sincroniza este dispositivo. */
export function useSyncPushSubscription(): void {
  useEffect(() => {
    const run = () => void resyncSubscription().catch(() => undefined);
    run();
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'PUSH_SUBSCRIPTION_CHANGED') run();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);
}
