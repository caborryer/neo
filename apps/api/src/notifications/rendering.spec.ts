import { DEFAULT_TEMPLATES } from './default-templates';
import { fill, pickGreeting, render, truncate } from './rendering';

describe('render (HU-37)', () => {
  it('reemplaza los placeholders conocidos', () => {
    const out = render({ title: 'Hola {nombre}', body: '{saludo} «{entrenamiento}» el {fecha}{hora}.' }, { nombre: 'Ana', saludo: '¡Hola, bonitas!', entrenamiento: 'Full Body', fecha: 'lunes', hora: ' a las 07:00' });
    expect(out).toEqual({ title: 'Hola Ana', body: '¡Hola, bonitas! «Full Body» el lunes a las 07:00.' });
  });

  it('elimina los placeholders desconocidos y los que no tienen valor, sin dejar espacios dobles', () => {
    expect(fill('Hola {nada} {nombre} {otro}!', { nombre: 'Ana' })).toBe('Hola Ana!');
    expect(fill('  {saludo}  Hola  ', {})).toBe('Hola');
    expect(fill('Ahora es el {fecha}{hora}', { fecha: 'lunes' })).toBe('Ahora es el lunes');
  });

  it('recorta título a 80 y mensaje a 500 con "…"', () => {
    const out = render({ title: 'T'.repeat(100), body: 'B'.repeat(600) }, {});
    expect(Array.from(out.title)).toHaveLength(80);
    expect(out.title.endsWith('…')).toBe(true);
    expect(Array.from(out.body)).toHaveLength(500);
    expect(out.body.endsWith('…')).toBe(true);
    expect(render({ title: 'corto', body: 'corto' }, {})).toEqual({ title: 'corto', body: 'corto' });
  });

  it('truncate no parte emojis a la mitad', () => {
    const t = truncate('🏋️‍♀️'.repeat(5), 4);
    expect(Array.from(t).length).toBeLessThanOrEqual(4);
    expect(() => encodeURIComponent(t)).not.toThrow();
  });

  it('el título queda en una sola línea', () => {
    expect(render({ title: 'A\n{titulo}', body: 'x' }, { titulo: 'B\nC' }).title).toBe('A B C');
  });

  it('un valor con llaves no se vuelve a interpretar (sin inyección de placeholders)', () => {
    expect(fill('{mensaje}', { mensaje: '{nombre}', nombre: 'Ana' })).toBe('{nombre}');
  });
});

describe('plantillas por defecto', () => {
  it('cubren los tipos externos, caben en los límites y usan como máximo 2 emojis', () => {
    // Se cuentan emojis como grafemas (una secuencia con ZWJ cuenta como uno).
    const emoji = (text: string) => [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(text)].filter((s) => /\p{Extended_Pictographic}/u.test(s.segment)).length;
    for (const [type, t] of Object.entries(DEFAULT_TEMPLATES)) {
      expect(Array.from(t!.title).length).toBeLessThanOrEqual(80);
      expect(Array.from(t!.body).length).toBeLessThanOrEqual(500);
      const count = emoji(`${t!.title} ${t!.body}`);
      expect({ type, ok: count <= 2 }).toEqual({ type, ok: true });
    }
    expect(Object.keys(DEFAULT_TEMPLATES)).toEqual(expect.arrayContaining(['WORKOUT_ASSIGNED', 'WORKOUT_RESCHEDULED', 'CHALLENGE_PUBLISHED', 'WORKOUT_REMINDER', 'DAILY_CHALLENGE_REMINDER', 'CHALLENGE_COMPLETED', 'WEEKLY_GOAL_REACHED', 'ANNOUNCEMENT', 'NEW_MESSAGE', 'NUTRITION_PLAN_ASSIGNED', 'MEAL_LOG_REVIEWED', 'FEEDBACK_RECEIVED', 'MEAL_LOG_PENDING_REVIEW']));
  });

  it('los de la Coach no llevan saludo', () => {
    expect(DEFAULT_TEMPLATES.FEEDBACK_RECEIVED!.body).toBe('{mensaje}');
    expect(DEFAULT_TEMPLATES.MEAL_LOG_PENDING_REVIEW!.body).toBe('{mensaje}');
  });
});

describe('pickGreeting (rotación)', () => {
  const g = [{ text: 'A' }, { text: 'B' }, { text: 'C' }];
  it('empieza en el primero y avanza en círculo', () => {
    expect(pickGreeting(g, null)).toEqual({ index: 0, text: 'A' });
    expect(pickGreeting(g, 0)).toEqual({ index: 1, text: 'B' });
    expect(pickGreeting(g, 2)).toEqual({ index: 0, text: 'A' });
  });
  it('si la lista cambió y el índice quedó fuera de rango, sigue siendo válido', () => {
    expect(pickGreeting(g, 7).text).toBe('C');
  });
  it('sin saludos activos devuelve texto vacío y conserva el índice', () => {
    expect(pickGreeting([], 3)).toEqual({ index: 3, text: '' });
  });
});
