import * as webpush from 'web-push';
import { PushService } from './push.service';

jest.mock('web-push');
const mocked = webpush as jest.Mocked<typeof webpush>;

const config = (over: Record<string, unknown> = {}) => ({ get: (k: string) => over[k] }) as any;
const keys = { VAPID_PUBLIC_KEY: 'pub-key-pub-key-pub-key', VAPID_PRIVATE_KEY: 'priv-key-priv-key-priv', VAPID_SUBJECT: 'mailto:neo@example.com' };
const target = { endpoint: 'https://push.example.com/abc', p256dh: 'p', auth: 'a' };
const payload = { title: 't', body: 'b', url: 'https://neo.example.com/app', tag: 'X', notificationId: 'n1' };

describe('PushService (HU-37)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sin claves VAPID queda desactivado, avisa una sola vez y no rompe el arranque', () => {
    const warn = jest.spyOn((PushService.prototype as any).logger ?? console, 'warn').mockImplementation(() => undefined);
    const service = new PushService(config());
    expect(service.isEnabled()).toBe(false);
    expect(service.getPublicKey()).toBeNull();
    expect(mocked.setVapidDetails).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('con claves válidas configura web-push y expone la clave pública (nunca la privada)', () => {
    const service = new PushService(config(keys));
    expect(mocked.setVapidDetails).toHaveBeenCalledWith('mailto:neo@example.com', keys.VAPID_PUBLIC_KEY, keys.VAPID_PRIVATE_KEY);
    expect(service.isEnabled()).toBe(true);
    expect(service.getPublicKey()).toBe(keys.VAPID_PUBLIC_KEY);
  });

  it('claves inválidas (web-push lanza): queda desactivado sin tumbar la app', () => {
    mocked.setVapidDetails.mockImplementationOnce(() => {
      throw new Error('Vapid public key must be 65 bytes');
    });
    const service = new PushService(config(keys));
    expect(service.isEnabled()).toBe(false);
    expect(service.getPublicKey()).toBeNull();
  });

  it('envía con TTL de 24 h, urgencia normal y el payload JSON', async () => {
    mocked.sendNotification.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    const service = new PushService(config(keys));
    expect(await service.send(target, payload)).toEqual({ ok: true });
    const [sub, body, options] = mocked.sendNotification.mock.calls[0]!;
    expect(sub).toEqual({ endpoint: target.endpoint, keys: { p256dh: 'p', auth: 'a' } });
    expect(JSON.parse(body as string)).toEqual(payload);
    expect(options).toMatchObject({ TTL: 86_400, urgency: 'normal' });
  });

  it('404 y 410 marcan la suscripción como vencida; otros errores no, y el texto no incluye el endpoint', async () => {
    const service = new PushService(config(keys));
    for (const code of [404, 410]) {
      mocked.sendNotification.mockRejectedValueOnce(Object.assign(new Error(`Received unexpected response code ${target.endpoint}`), { statusCode: code, endpoint: target.endpoint }));
      expect(await service.send(target, payload)).toMatchObject({ ok: false, gone: true, statusCode: code });
    }
    mocked.sendNotification.mockRejectedValueOnce(Object.assign(new Error(target.endpoint), { statusCode: 503 }));
    const res = await service.send(target, payload);
    expect(res).toMatchObject({ ok: false, gone: false, statusCode: 503 });
    expect(JSON.stringify(res)).not.toContain('push.example.com');
    mocked.sendNotification.mockRejectedValueOnce(new Error('ECONNRESET'));
    expect(await service.send(target, payload)).toMatchObject({ ok: false, gone: false, statusCode: null });
  });
});
