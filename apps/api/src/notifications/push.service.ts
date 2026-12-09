import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  notificationId: string | null;
}

export type PushResult = { ok: true } | { ok: false; statusCode: number | null; gone: boolean; error: string };

/**
 * Envoltorio de web-push. Sin claves VAPID el canal queda desactivado: la app arranca igual y se avisa una sola vez.
 * Nunca se registran endpoints ni claves: solo códigos de estado.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly publicKey: string | null;
  private readonly enabled: boolean;

  constructor(config: ConfigService) {
    const pub = config.get<string>('VAPID_PUBLIC_KEY');
    const priv = config.get<string>('VAPID_PRIVATE_KEY');
    const subject = config.get<string>('VAPID_SUBJECT') ?? 'mailto:admin@neo.local';
    let ok = false;
    if (pub && priv) {
      try {
        webpush.setVapidDetails(subject, pub, priv);
        ok = true;
      } catch {
        this.logger.warn('Las claves VAPID no son válidas: el canal push queda desactivado. Genera un par nuevo con "npm run vapid:keys -w @neo/api".');
      }
    } else {
      this.logger.warn('VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY no configuradas: el canal push queda desactivado (el correo de respaldo sigue funcionando).');
    }
    this.enabled = ok;
    this.publicKey = ok ? (pub ?? null) : null;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getPublicKey(): string | null {
    return this.publicKey;
  }

  /** TTL de 24 h y urgencia normal. 404/410 significan que la suscripción ya no existe (gone=true). */
  async send(target: PushTarget, payload: PushPayload): Promise<PushResult> {
    try {
      await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(payload), {
        TTL: 24 * 60 * 60,
        urgency: 'normal',
        timeout: 10_000,
      });
      return { ok: true };
    } catch (err) {
      const statusCode = typeof (err as { statusCode?: unknown })?.statusCode === 'number' ? (err as { statusCode: number }).statusCode : null;
      return {
        ok: false,
        statusCode,
        gone: statusCode === 404 || statusCode === 410,
        error: statusCode ? `El servicio de push respondió ${statusCode}` : 'No se pudo contactar al servicio de push',
      };
    }
  }
}
