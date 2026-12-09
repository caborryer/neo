import { getPermission, isIosNotStandalone, isPushSupported, resyncSubscription, subscribe, unsubscribe, urlBase64ToUint8Array } from './push';
import { installPushEnv, resetUserAgent, setUserAgent, uninstallPushEnv } from './pushTestEnv';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

interface Call { method: string; path: string; body: any }
function mockFetch() {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push({ method: init?.method ?? 'GET', path: new URL(String(input)).pathname.replace('/api/v1', ''), body: init?.body ? JSON.parse(init.body as string) : undefined });
    return new Response(JSON.stringify({ data: { subscribed: true, removed: true } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  return calls;
}

afterEach(() => {
  uninstallPushEnv();
  resetUserAgent();
  vi.restoreAllMocks();
});

describe('urlBase64ToUint8Array', () => {
  it('decodifica base64url con y sin relleno', () => {
    expect([...urlBase64ToUint8Array('AQAB')]).toEqual([1, 0, 1]);
    expect([...urlBase64ToUint8Array('AQ')]).toEqual([1]);
  });
  it('convierte - y _ en + y /', () => {
    expect([...urlBase64ToUint8Array('-_-_')]).toEqual([251, 255, 191]);
  });
});

describe('isPushSupported / getPermission', () => {
  it('sin service worker no hay soporte', () => {
    expect(isPushSupported()).toBe(false);
    expect(getPermission()).toBe('unsupported');
  });
  it('con service worker, PushManager y Notification hay soporte', () => {
    installPushEnv({ permission: 'granted' });
    expect(isPushSupported()).toBe(true);
    expect(getPermission()).toBe('granted');
  });
});

describe('isIosNotStandalone', () => {
  it('iPhone en Safari (sin instalar) → true', () => {
    setUserAgent(IPHONE);
    expect(isIosNotStandalone()).toBe(true);
  });
  it('iPhone con la app en pantalla de inicio → false', () => {
    setUserAgent(IPHONE, { standalone: true });
    expect(isIosNotStandalone()).toBe(false);
  });
  it('iPadOS que se identifica como Mac pero es táctil → true', () => {
    setUserAgent(IPAD_AS_MAC, { touchPoints: 5 });
    expect(isIosNotStandalone()).toBe(true);
  });
  it('un Mac de escritorio y Android → false', () => {
    setUserAgent(IPAD_AS_MAC, { touchPoints: 0 });
    expect(isIosNotStandalone()).toBe(false);
    setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36');
    expect(isIosNotStandalone()).toBe(false);
  });
});

describe('subscribe / unsubscribe / resync', () => {
  it('subscribe crea la suscripción con la clave VAPID y la registra en el servidor', async () => {
    const env = installPushEnv({ permission: 'granted' });
    const calls = mockFetch();
    await subscribe('AQAB');
    expect(env.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) });
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.path).toBe('/notifications/push/subscriptions');
    expect(post.body).toMatchObject({ endpoint: 'https://push.example.com/send/abc123', keys: { p256dh: 'P256', auth: 'AUTH' } });
    expect(typeof post.body.userAgent).toBe('string');
  });

  it('subscribe reutiliza la suscripción existente', async () => {
    const env = installPushEnv({ permission: 'granted', existing: true });
    mockFetch();
    await subscribe('AQAB');
    expect(env.pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('unsubscribe avisa al servidor con el endpoint y luego da de baja en el navegador', async () => {
    const env = installPushEnv({ permission: 'granted', existing: true });
    const calls = mockFetch();
    await unsubscribe();
    const del = calls.find((c) => c.method === 'DELETE')!;
    expect(del.path).toBe('/notifications/push/subscriptions');
    expect(del.body).toEqual({ endpoint: 'https://push.example.com/send/abc123' });
    expect(env.sub!.unsubscribe).toHaveBeenCalled();
  });

  it('unsubscribe sin suscripción local no hace nada', async () => {
    installPushEnv({ permission: 'granted' });
    const calls = mockFetch();
    await unsubscribe();
    expect(calls).toHaveLength(0);
  });

  it('resync solo reenvía si hay permiso concedido y suscripción', async () => {
    installPushEnv({ permission: 'default', existing: true });
    let calls = mockFetch();
    await resyncSubscription();
    expect(calls).toHaveLength(0);

    uninstallPushEnv();
    vi.restoreAllMocks();
    installPushEnv({ permission: 'granted', existing: true });
    calls = mockFetch();
    await resyncSubscription();
    expect(calls.map((c) => c.method)).toEqual(['POST']);

    uninstallPushEnv();
    vi.restoreAllMocks();
    installPushEnv({ permission: 'granted', existing: false });
    calls = mockFetch();
    await resyncSubscription();
    expect(calls).toHaveLength(0);
  });
});
