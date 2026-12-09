import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('validateEnv', () => {
  it('aplica valores por defecto', () => {
    const env = validateEnv(base);
    expect(env.API_PORT).toBe(3000);
    expect(env.ACCESS_TOKEN_TTL_MINUTES).toBe(15);
  });

  it('rechaza secretos cortos', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'corto' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rechaza si falta DATABASE_URL', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });
});

describe('validateEnv · avisos push (HU-37)', () => {
  it('por defecto el worker está encendido y VAPID es opcional (la app arranca sin claves)', () => {
    const env = validateEnv(base);
    expect(env.NOTIFICATIONS_WORKER).toBe('on');
    expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
    expect(env.VAPID_PRIVATE_KEY).toBeUndefined();
  });

  it('variables vacías (VAPID_PUBLIC_KEY=) se tratan como ausentes', () => {
    const env = validateEnv({ ...base, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: '' });
    expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
  });

  it('VAPID_SUBJECT por defecto sale del correo de MAIL_FROM, o admin@neo.local', () => {
    expect(validateEnv({ ...base, MAIL_FROM: 'Neo <no-reply@midominio.com>' }).VAPID_SUBJECT).toBe('mailto:no-reply@midominio.com');
    expect(validateEnv({ ...base, MAIL_FROM: 'ayuda@midominio.com' }).VAPID_SUBJECT).toBe('mailto:ayuda@midominio.com');
    expect(validateEnv({ ...base, MAIL_FROM: 'sin correo' }).VAPID_SUBJECT).toBe('mailto:admin@neo.local');
    expect(validateEnv(base).VAPID_SUBJECT).toBe('mailto:no-reply@neo.local');
  });

  it('acepta un subject explícito mailto: o https:// y rechaza otros', () => {
    expect(validateEnv({ ...base, VAPID_SUBJECT: 'https://neo.example.com' }).VAPID_SUBJECT).toBe('https://neo.example.com');
    expect(() => validateEnv({ ...base, VAPID_SUBJECT: 'ftp://x' })).toThrow(/VAPID_SUBJECT/);
  });

  it('NOTIFICATIONS_WORKER solo admite on/off', () => {
    expect(validateEnv({ ...base, NOTIFICATIONS_WORKER: 'off' }).NOTIFICATIONS_WORKER).toBe('off');
    expect(() => validateEnv({ ...base, NOTIFICATIONS_WORKER: 'maybe' })).toThrow(/NOTIFICATIONS_WORKER/);
  });
});

describe('validateEnv · producción', () => {
  const prod = { ...base, NODE_ENV: 'production', SMTP_HOST: 'smtp.proveedor.com', WEB_ORIGIN: 'https://neo.example.com', JWT_ACCESS_SECRET: 'x'.repeat(40), JWT_REFRESH_SECRET: 'y'.repeat(40) };

  it('acepta una configuración correcta', () => {
    expect(validateEnv(prod).NODE_ENV).toBe('production');
  });

  it('VAPID puede faltar en producción (push apagado), pero un par a medias es un error', () => {
    expect(() => validateEnv(prod)).not.toThrow();
    expect(() => validateEnv({ ...prod, VAPID_PUBLIC_KEY: 'p'.repeat(30), VAPID_PRIVATE_KEY: 'q'.repeat(30) })).not.toThrow();
    expect(() => validateEnv({ ...prod, VAPID_PUBLIC_KEY: 'p'.repeat(30) })).toThrow(/VAPID/);
  });
  it('rechaza secretos de ejemplo', () => {
    expect(() => validateEnv({ ...prod, JWT_ACCESS_SECRET: 'cambia-esto-por-un-secreto-largo-de-32-caracteres-o-mas' })).toThrow(/valor de ejemplo/);
  });
  it('rechaza secretos iguales', () => {
    expect(() => validateEnv({ ...prod, JWT_REFRESH_SECRET: prod.JWT_ACCESS_SECRET })).toThrow(/distintos/);
  });
  it('exige https y cookies seguras', () => {
    expect(() => validateEnv({ ...prod, WEB_ORIGIN: 'http://neo.example.com' })).toThrow(/https/);
    expect(() => validateEnv({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
  });
  it('exige un proveedor de correo real: SMTP distinto de localhost o Resend con su clave', () => {
    expect(() => validateEnv({ ...prod, SMTP_HOST: 'localhost' })).toThrow(/SMTP_HOST/);
    expect(() => validateEnv({ ...prod, SMTP_HOST: 'localhost', MAIL_PROVIDER: 'resend' })).toThrow(/RESEND_API_KEY/);
    expect(validateEnv({ ...prod, SMTP_HOST: 'localhost', MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_123' }).MAIL_PROVIDER).toBe('resend');
  });
  it('con Brevo exige BREVO_API_KEY en producción', () => {
    expect(() => validateEnv({ ...prod, SMTP_HOST: 'localhost', MAIL_PROVIDER: 'brevo' })).toThrow(/BREVO_API_KEY es obligatoria con MAIL_PROVIDER=brevo/);
    expect(validateEnv({ ...prod, SMTP_HOST: 'localhost', MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'xkeysib-123' }).MAIL_PROVIDER).toBe('brevo');
    expect(() => validateEnv({ ...base, MAIL_PROVIDER: 'otro' })).toThrow(/MAIL_PROVIDER/);
  });
  it('lee PORT, API_HOST y CLIENT_IP_HEADER para Railway', () => {
    const env = validateEnv({ ...prod, PORT: '8080', API_HOST: '::', CLIENT_IP_HEADER: 'x-real-ip' });
    expect([env.PORT, env.API_HOST, env.CLIENT_IP_HEADER]).toEqual([8080, '::', 'x-real-ip']);
    expect(() => validateEnv({ ...prod, CLIENT_IP_HEADER: 'x real ip; drop' })).toThrow(/CLIENT_IP_HEADER/);
  });
  it('rechaza DISABLE_RATE_LIMIT en producción pero lo permite fuera', () => {
    expect(() => validateEnv({ ...prod, DISABLE_RATE_LIMIT: 'true' })).toThrow(/DISABLE_RATE_LIMIT/);
    expect(validateEnv({ ...base, DISABLE_RATE_LIMIT: 'true' }).DISABLE_RATE_LIMIT).toBe(true);
  });
  it('en desarrollo los secretos de ejemplo siguen permitidos', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'cambia-esto-por-un-secreto-largo-de-32-caracteres-o-mas' })).not.toThrow();
  });
  it('parsea TRUST_PROXY y SMTP_SECURE', () => {
    const env = validateEnv({ ...base, TRUST_PROXY: '1', SMTP_SECURE: 'true' });
    expect(env.TRUST_PROXY).toBe(1);
    expect(env.SMTP_SECURE).toBe(true);
    expect(validateEnv(base).HTTP_LOG).toBe(true);
  });
});
