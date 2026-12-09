/**
 * HU-37: registra /sw.js (solo avisos push; sin caché offline). Solo en producción,
 * o en desarrollo con VITE_ENABLE_SW=true. Nunca bloquea el render ni lanza errores.
 */
export function registerServiceWorker(): void {
  const enabled = import.meta.env.PROD || import.meta.env.VITE_ENABLE_SW === 'true';
  if (!enabled || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => console.warn('No se pudo registrar el service worker', err));
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
