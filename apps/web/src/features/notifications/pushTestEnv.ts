import { vi } from 'vitest';

/** Entorno de Web Push simulado para pruebas (jsdom no trae service workers ni PushManager). */
export interface PushEnv {
  sub: { endpoint: string; toJSON: () => unknown; unsubscribe: ReturnType<typeof vi.fn> } | null;
  pushManager: { getSubscription: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> };
  requestPermission: ReturnType<typeof vi.fn>;
}

export function installPushEnv({ permission = 'default', result = 'granted', existing = false }: { permission?: NotificationPermission; result?: NotificationPermission; existing?: boolean } = {}): PushEnv {
  const makeSub = () => ({
    endpoint: 'https://push.example.com/send/abc123',
    toJSON: () => ({ endpoint: 'https://push.example.com/send/abc123', keys: { p256dh: 'P256', auth: 'AUTH' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  });
  const env = {} as PushEnv;
  env.sub = existing ? makeSub() : null;
  env.pushManager = {
    getSubscription: vi.fn(async () => env.sub),
    subscribe: vi.fn(async () => (env.sub = makeSub())),
  };
  env.requestPermission = vi.fn(async () => result);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager: env.pushManager }), addEventListener: vi.fn(), removeEventListener: vi.fn() },
  });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission, requestPermission: env.requestPermission }));
  return env;
}

export function uninstallPushEnv() {
  vi.unstubAllGlobals();
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
}

export function setUserAgent(ua: string, { standalone = false, touchPoints = 0 }: { standalone?: boolean; touchPoints?: number } = {}) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua });
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: touchPoints });
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: standalone && q.includes('standalone'), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never;
}

export function resetUserAgent() {
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  for (const k of ['userAgent', 'maxTouchPoints']) delete (navigator as unknown as Record<string, unknown>)[k];
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete (window as unknown as Record<string, unknown>).matchMedia;
}
