import { z } from 'zod';

/** Variables opcionales que llegan vacías (VAPID_PUBLIC_KEY=) se tratan como ausentes. */
const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

/** VAPID_SUBJECT por defecto: mailto: con el correo de MAIL_FROM (o admin@neo.local). */
export function defaultVapidSubject(mailFrom: string): string {
  const match = /<([^<>]+)>\s*$/.exec(mailFrom.trim());
  const email = (match ? match[1]! : mailFrom).trim();
  return /^[^\s@<>]+@[^\s@<>]+$/.test(email) ? `mailto:${email}` : 'mailto:admin@neo.local';
}

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  // Plataformas como Railway inyectan PORT (también lo usan sus healthchecks); si existe, manda sobre API_PORT.
  PORT: z.coerce.number().int().positive().optional(),
  // Interfaz de escucha. Railway usa red privada IPv6: allí debe ser "::" (escucha IPv4 e IPv6). Por defecto, todas las IPv4.
  API_HOST: z.string().default('0.0.0.0'),
  // Cabecera con la IP real de la usuaria cuando el proxy de confianza la sobrescribe (Railway: x-real-ip). Vacía = no se usa.
  CLIENT_IP_HEADER: z.string().regex(/^[A-Za-z0-9-]+$/).optional(),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET debe tener al menos 32 caracteres'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET debe tener al menos 32 caracteres'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(14),
  // Cookies: Secure por defecto solo en producción.
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  // Correo: "smtp" (por defecto), "resend" o "brevo" (APIs HTTPS; necesarias en Railway sin plan Pro, que bloquea SMTP).
  // Brevo no exige dominio propio, solo un remitente verificado.
  MAIL_PROVIDER: z.enum(['smtp', 'resend', 'brevo']).default('smtp'),
  RESEND_API_KEY: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  // Almacenamiento de imágenes: disco local en desarrollo; en producción se reemplaza por S3 (§9.2).
  STORAGE_DIR: z.string().default('./storage'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(25).default(5),
  MAIL_FROM: z.string().default('Neo <no-reply@neo.local>'),
  // SMTP con autenticación para producción (en desarrollo, Mailpit no la usa).
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  // HU-37: Web Push. Genera las claves con `npm run vapid:keys -w @neo/api`. Sin ellas el canal push queda desactivado
  // (la app arranca igual y se avisa una vez en el log); el correo de respaldo sigue funcionando.
  VAPID_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().min(20).optional()),
  VAPID_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().min(20).optional()),
  // Contacto para los servicios de push: "mailto:..." o una URL https. Por defecto, el correo de MAIL_FROM.
  VAPID_SUBJECT: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((v) => v.startsWith('mailto:') || v.startsWith('https://'), 'VAPID_SUBJECT debe empezar por mailto: o https://')
      .optional(),
  ),
  // HU-37: "off" desactiva el worker de envíos y el programador de recordatorios en este proceso
  // (pruebas, o réplicas adicionales de la API: basta una réplica con el worker encendido).
  NOTIFICATIONS_WORKER: z.enum(['on', 'off']).default('on'),
  // Detrás de nginx u otro proxy: número de saltos de confianza para leer la IP real (X-Forwarded-For).
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  // Solo para pruebas E2E: desactiva el límite de peticiones. Se rechaza en producción.
  DISABLE_RATE_LIMIT: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  // Silencia el log de peticiones (por ejemplo en pruebas).
  HTTP_LOG: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

const schema = baseSchema.transform((env) => ({ ...env, VAPID_SUBJECT: env.VAPID_SUBJECT ?? defaultVapidSubject(env.MAIL_FROM) }));

const PLACEHOLDER = /cambia-esto|changeme|change-me|example|secret-key/i;

/** Reglas extra que solo aplican en producción: evitan arrancar con una configuración insegura por descuido. */
function productionProblems(env: z.infer<typeof schema>): string[] {
  const problems: string[] = [];
  if (env.DISABLE_RATE_LIMIT) problems.push('DISABLE_RATE_LIMIT no puede activarse en producción');
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    if (PLACEHOLDER.test(env[key])) problems.push(`${key} parece un valor de ejemplo; genera uno con openssl rand -hex 32`);
  }
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) problems.push('JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser distintos');
  if (!env.WEB_ORIGIN.startsWith('https://')) problems.push('WEB_ORIGIN debe usar https:// (RNF-03)');
  if (env.MAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) problems.push('RESEND_API_KEY es obligatoria con MAIL_PROVIDER=resend');
  if (env.MAIL_PROVIDER === 'brevo' && !env.BREVO_API_KEY) problems.push('BREVO_API_KEY es obligatoria con MAIL_PROVIDER=brevo');
  if (env.MAIL_PROVIDER === 'smtp' && env.SMTP_HOST === 'localhost') problems.push('SMTP_HOST sigue en localhost: configura tu proveedor de correo (SMTP_* o MAIL_PROVIDER=resend|brevo)');
  if (env.COOKIE_SECURE === false) problems.push('COOKIE_SECURE no puede ser false en producción');
  // VAPID puede faltar en producción (el push queda apagado), pero un par a medias es un error de configuración.
  if (Boolean(env.VAPID_PUBLIC_KEY) !== Boolean(env.VAPID_PRIVATE_KEY)) problems.push('VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY deben configurarse juntas');
  return problems;
}

export type Env = z.infer<typeof schema>;

/** Valida las variables de entorno al arrancar; falla rápido con un mensaje claro. */
export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = schema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Variables de entorno inválidas: ${issues}`);
  }
  if (parsed.data.NODE_ENV === 'production') {
    const problems = productionProblems(parsed.data);
    if (problems.length) throw new Error(`Configuración insegura para producción: ${problems.join('; ')}`);
  }
  return parsed.data;
}
