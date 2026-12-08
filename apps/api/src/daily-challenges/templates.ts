import type { DailyChallengeTemplateDto } from '@neo/shared-types';

/**
 * Plantillas de retos diarios (HU-36). Viven en código: no hay semilla en base de datos.
 * La web las usa para precargar el formulario; la Coach puede editar todo antes de guardar.
 * Las instrucciones son un paso por línea (sin numerar): la web las muestra como lista ordenada.
 */

interface Variation {
  description: string;
  instructions: string[];
}

const lines = (steps: string[]) => steps.join('\n');

const PLANK_VARIATIONS: Record<string, Variation> = {
  'Plancha tradicional': {
    description: 'Fortalece el abdomen, la espalda baja y los hombros manteniendo el cuerpo en una sola línea.',
    instructions: [
      'Apoya antebrazos y puntas de los pies, con los codos justo debajo de los hombros.',
      'Alinea cabeza, cadera y talones; mira un punto en el suelo.',
      'Contrae el abdomen y los glúteos, sin hundir la cadera ni subirla de más.',
      'Respira de forma lenta y continua durante todo el tiempo.',
    ],
  },
  'Plancha sobre antebrazos': {
    description: 'Trabaja el abdomen profundo y estabiliza los hombros con el peso repartido en los antebrazos.',
    instructions: [
      'Apoya los antebrazos en el suelo con los codos debajo de los hombros.',
      'Estira las piernas y apóyate en las puntas de los pies.',
      'Mantén cabeza, cadera y talones alineados y el abdomen contraído.',
      'Respira con calma; si la cadera cae, descansa y retoma.',
    ],
  },
  'Plancha alta': {
    description: 'Activa abdomen, hombros y brazos en la posición de arriba de una flexión.',
    instructions: [
      'Coloca las manos bajo los hombros con los brazos extendidos.',
      'Estira las piernas y alinea cabeza, cadera y talones.',
      'Contrae el abdomen y empuja el suelo con las manos, sin bloquear los codos.',
      'Respira con calma y evita hundir la cadera.',
    ],
  },
  'Plancha lateral derecha': {
    description: 'Trabaja los oblicuos y la estabilidad del tronco sobre el lado derecho.',
    instructions: [
      'Acuéstate sobre el lado derecho y apoya el antebrazo con el codo bajo el hombro.',
      'Eleva la cadera hasta alinear cabeza, cadera y talones.',
      'Contrae el abdomen y mantén el cuerpo en un solo plano, sin rotar hacia delante.',
      'Respira con calma; baja con control cuando termines.',
    ],
  },
  'Plancha lateral izquierda': {
    description: 'Trabaja los oblicuos y la estabilidad del tronco sobre el lado izquierdo.',
    instructions: [
      'Acuéstate sobre el lado izquierdo y apoya el antebrazo con el codo bajo el hombro.',
      'Eleva la cadera hasta alinear cabeza, cadera y talones.',
      'Contrae el abdomen y mantén el cuerpo en un solo plano, sin rotar hacia delante.',
      'Respira con calma; baja con control cuando termines.',
    ],
  },
  'Plancha con apoyo de rodillas': {
    description: 'Versión más suave para aprender la postura y fortalecer el abdomen sin tanta carga.',
    instructions: [
      'Apoya antebrazos y rodillas, con los codos bajo los hombros.',
      'Alinea cabeza, cadera y rodillas formando una línea recta.',
      'Contrae el abdomen sin hundir la cadera ni arquear la espalda.',
      'Respira de forma continua durante todo el tiempo.',
    ],
  },
  'Plancha con elevación de pierna': {
    description: 'Suma trabajo de glúteos y estabilidad de la cadera a la plancha básica.',
    instructions: [
      'Adopta la plancha tradicional con el abdomen contraído.',
      'Eleva una pierna unos centímetros, sin girar la cadera.',
      'Mantén la posición y cambia de pierna a mitad del tiempo.',
      'Respira con calma y baja la pierna si pierdes la alineación.',
    ],
  },
  'Plancha con toque de hombros': {
    description: 'Entrena la estabilidad del tronco mientras los brazos se turnan para tocar el hombro contrario.',
    instructions: [
      'Colócate en plancha alta con los pies un poco separados para tener más base.',
      'Lleva una mano al hombro contrario sin balancear la cadera.',
      'Regresa la mano al suelo y alterna con la otra.',
      'Muévete despacio, con el abdomen contraído, y respira de forma continua.',
    ],
  },
  'Plancha con desplazamiento': {
    description: 'Trabaja el abdomen y los hombros alternando el apoyo entre antebrazos y manos.',
    instructions: [
      'Empieza en plancha sobre antebrazos con el abdomen contraído.',
      'Sube a plancha alta apoyando una mano y luego la otra.',
      'Regresa a los antebrazos y alterna el brazo con el que empiezas.',
      'Mantén la cadera estable y respira sin contener el aire.',
    ],
  },
  'Plancha con elevación alternada de piernas': {
    description: 'Fortalece abdomen y glúteos mientras el tronco se mantiene firme y las piernas se turnan.',
    instructions: [
      'Adopta la plancha sobre antebrazos con el cuerpo alineado.',
      'Eleva una pierna de forma controlada y bájala sin apoyarla del todo.',
      'Alterna con la otra pierna sin girar ni subir la cadera.',
      'Respira con calma y descansa si se hunde la espalda baja.',
    ],
  },
  'Plancha lateral con elevación de cadera': {
    description: 'Trabaja los oblicuos con un movimiento corto de subida y bajada de la cadera.',
    instructions: [
      'Adopta la plancha lateral apoyando el antebrazo bajo el hombro.',
      'Baja la cadera casi hasta el suelo, con control.',
      'Súbela de nuevo hasta alinear cabeza, cadera y talones.',
      'Haz la mitad del tiempo en cada lado y respira de forma continua.',
    ],
  },
  'Plancha alta con toque de hombros': {
    description: 'Combina la estabilidad de la plancha alta con toques alternados que exigen control del tronco.',
    instructions: [
      'Colócate en plancha alta con los pies separados al ancho de los hombros.',
      'Toca el hombro contrario con una mano sin mover la cadera.',
      'Regresa la mano al suelo y alterna con la otra.',
      'Mantén el abdomen contraído y respira sin prisa.',
    ],
  },
  'Plancha con rodilla al pecho': {
    description: 'Activa el abdomen bajo al llevar cada rodilla hacia el pecho con el tronco estable.',
    instructions: [
      'Colócate en plancha alta con el cuerpo alineado.',
      'Lleva una rodilla hacia el pecho sin levantar la cadera.',
      'Regresa la pierna a su lugar y alterna con la otra.',
      'Contrae el abdomen y respira de forma continua.',
    ],
  },
  'Plancha lateral derecha e izquierda': {
    description: 'Equilibra el trabajo de los oblicuos de ambos lados en un mismo día.',
    instructions: [
      'Empieza en plancha lateral sobre el lado derecho, con el codo bajo el hombro.',
      'Mantén cabeza, cadera y talones alineados y el abdomen contraído.',
      'Baja con control, cambia al lado izquierdo y repite la posición.',
      'Respira con calma; el tiempo indicado es para cada lado.',
    ],
  },
  'Plancha con desplazamiento lateral': {
    description: 'Entrena el abdomen y las caderas al caminar de lado manteniendo la postura de plancha.',
    instructions: [
      'Colócate en plancha alta con el cuerpo alineado.',
      'Da un paso lateral con la mano y el pie del mismo lado, y junta el otro lado.',
      'Alterna la dirección a mitad del tiempo.',
      'Mantén la cadera nivelada y respira de forma continua.',
    ],
  },
  'Plancha con elevación alternada de brazos': {
    description: 'Desafía la estabilidad del tronco al quitar el apoyo de un brazo a la vez.',
    instructions: [
      'Colócate en plancha alta con los pies separados para ganar estabilidad.',
      'Extiende un brazo hacia delante sin girar la cadera.',
      'Regresa la mano al suelo y alterna con el otro brazo.',
      'Contrae el abdomen y respira sin contener el aire.',
    ],
  },
  'Plancha lateral con rotación': {
    description: 'Trabaja oblicuos y movilidad del tronco al pasar el brazo por debajo del cuerpo.',
    instructions: [
      'Adopta la plancha lateral apoyando la mano bajo el hombro y el otro brazo hacia el techo.',
      'Pasa el brazo libre por debajo del cuerpo girando el tronco con control.',
      'Regresa abriendo el pecho de nuevo hacia el techo.',
      'Haz la mitad del tiempo en cada lado y respira de forma continua.',
    ],
  },
  'Plancha con rodilla al codo': {
    description: 'Fortalece el abdomen y los oblicuos al acercar cada rodilla al codo del mismo lado.',
    instructions: [
      'Colócate en plancha alta con el cuerpo alineado.',
      'Lleva una rodilla hacia el codo del mismo lado, sin hundir la cadera.',
      'Regresa la pierna y alterna con la otra.',
      'Mantén el abdomen contraído y respira de forma continua.',
    ],
  },
  'Reto final: plancha tradicional': {
    description: 'Cierre del programa: mantén la plancha tradicional con la técnica que fuiste afinando.',
    instructions: [
      'Apoya antebrazos y puntas de los pies, con los codos bajo los hombros.',
      'Alinea cabeza, cadera y talones y contrae abdomen y glúteos.',
      'Respira de forma lenta y continua; si pierdes la postura, descansa y retoma.',
      'Al terminar, baja con control y celebra tu constancia.',
    ],
  },
};

/** [nombre de la variación, segundos, nota de duración] en el orden de los 30 días. */
const PLANK_DAYS: Array<[string, number, string?]> = [
  ['Plancha tradicional', 15],
  ['Plancha sobre antebrazos', 20],
  ['Plancha alta', 20],
  ['Plancha lateral derecha', 15],
  ['Plancha lateral izquierda', 15],
  ['Plancha con apoyo de rodillas', 25],
  ['Plancha tradicional', 25],
  ['Plancha con elevación de pierna', 20],
  ['Plancha con toque de hombros', 20],
  ['Plancha lateral derecha', 20],
  ['Plancha lateral izquierda', 20],
  ['Plancha con desplazamiento', 20],
  ['Plancha tradicional', 30],
  ['Plancha con elevación alternada de piernas', 25],
  ['Plancha lateral con elevación de cadera', 15],
  ['Plancha alta con toque de hombros', 30],
  ['Plancha sobre antebrazos', 35],
  ['Plancha con rodilla al pecho', 25],
  ['Plancha lateral derecha', 25],
  ['Plancha lateral izquierda', 25],
  ['Plancha tradicional', 40],
  ['Plancha con desplazamiento lateral', 30],
  ['Plancha con elevación alternada de brazos', 25],
  ['Plancha lateral con rotación', 20],
  ['Plancha sobre antebrazos', 45],
  ['Plancha con rodilla al codo', 30],
  ['Plancha alta', 50],
  ['Plancha lateral derecha e izquierda', 30, 'cada lado'],
  ['Plancha tradicional', 60],
  ['Reto final: plancha tradicional', 60],
];

export const PLANK_30_TEMPLATE: DailyChallengeTemplateDto = {
  key: 'plancha-abdominal-30',
  name: 'Plancha abdominal 30 días',
  description:
    'Reto progresivo de 30 días con variaciones de plancha. Los tiempos son orientativos: adapta la duración a tu condición, descansa cuando lo necesites y detente si sientes dolor.',
  days: PLANK_DAYS.map(([name, durationSeconds, note], i) => {
    const variation = PLANK_VARIATIONS[name];
    if (!variation) throw new Error(`Falta la variación «${name}» en la plantilla`);
    return {
      dayNumber: i + 1,
      name,
      description: variation.description,
      instructions: lines(variation.instructions),
      durationSeconds,
      durationNote: note ?? null,
    };
  }),
};

export const DAILY_CHALLENGE_TEMPLATES: DailyChallengeTemplateDto[] = [PLANK_30_TEMPLATE];
