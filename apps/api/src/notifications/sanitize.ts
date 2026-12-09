/** Texto de error seguro para guardar en BD o log: sin URLs (endpoints), correos ni tokens. Máx. 500 caracteres. */
export function sanitizeError(input: unknown): string {
  const raw = input instanceof Error ? input.message : typeof input === 'string' ? input : 'Error desconocido';
  return raw
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[correo]')
    .replace(/[A-Za-z0-9_\-+/=]{32,}/g, '[token]')
    .slice(0, 500);
}
