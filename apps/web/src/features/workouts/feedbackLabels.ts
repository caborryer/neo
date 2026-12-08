/** Partes de la etiqueta de cada nivel de "¿Cómo te sentiste?" (1-5): texto principal y aclaración opcional. */
export const FEELING_PARTS: Record<number, { short: string; extra?: string }> = {
  1: { short: 'Débil', extra: '(¡Cristo Redentor!)' },
  2: { short: 'Cansada' },
  3: { short: 'Bien' },
  4: { short: 'Fuerte' },
  5: { short: '¡Una diosa!' },
};

/** Etiqueta completa de cada nivel (1-5), p. ej. "Débil (¡Cristo Redentor!)". */
export const FEELING_LABELS: Record<number, string> = Object.fromEntries(
  Object.entries(FEELING_PARTS).map(([n, p]) => [n, p.extra ? `${p.short} ${p.extra}` : p.short]),
);

export const FEELING_VALUES = [1, 2, 3, 4, 5] as const;
