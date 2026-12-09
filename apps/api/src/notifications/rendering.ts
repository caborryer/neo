import { NOTIFICATION_BODY_MAX, NOTIFICATION_TITLE_MAX } from '@neo/validation';

/** Variables que admiten las plantillas. Cualquier otra se elimina al renderizar. */
export const TEMPLATE_VARIABLES = ['saludo', 'nombre', 'entrenamiento', 'fecha', 'hora', 'reto', 'titulo', 'mensaje', 'enlace'] as const;
export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];
export type TemplateVars = Partial<Record<TemplateVariable, string>>;

const KNOWN = new Set<string>(TEMPLATE_VARIABLES);

/** Recorta a `max` caracteres (por puntos de código, sin partir emojis) y agrega "…" si hubo recorte. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max - 1).join('').trimEnd()}…`;
}

/** Reemplaza {variables}; las desconocidas desaparecen, los espacios sobrantes se compactan. */
export function fill(template: string, vars: TemplateVars): string {
  return template
    .replace(/\{([A-Za-z_]+)\}/g, (_m, name: string) => (KNOWN.has(name) ? (vars[name as TemplateVariable] ?? '') : ''))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.;:!?])/g, '$1')
    .trim();
}

/** Título (≤ 80) y mensaje (≤ 500) listos para enviar. El título va siempre en una sola línea. */
export function render(template: { title: string; body: string }, vars: TemplateVars): { title: string; body: string } {
  return {
    title: truncate(fill(template.title, vars).replace(/\s*\n\s*/g, ' '), NOTIFICATION_TITLE_MAX),
    body: truncate(fill(template.body, vars), NOTIFICATION_BODY_MAX),
  };
}

export interface GreetingLike {
  text: string;
}

/**
 * Rotación round-robin: el siguiente saludo activo después de `lastIndex` (posición en la lista ordenada
 * por `sortOrder`). `greetings` debe llegar ya filtrada (solo activos) y ordenada. Sin saludos → texto vacío.
 */
export function pickGreeting(greetings: GreetingLike[], lastIndex: number | null): { index: number | null; text: string } {
  if (greetings.length === 0) return { index: lastIndex, text: '' };
  const index = lastIndex === null || lastIndex < 0 ? 0 : (lastIndex + 1) % greetings.length;
  return { index, text: greetings[index]!.text };
}
