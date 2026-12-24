import type { Fingering } from '../instruments/fingering.ts';
import type { InstrumentProfile } from '../instruments/types.ts';

const SVG = 'http://www.w3.org/2000/svg';
const WIDTH = 120;
const HEIGHT = 190;
const LEFT = 24;
const RIGHT = 96;
const NUT = 44;
const BOTTOM = 184;

function shape(name: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  if (text !== undefined) el.textContent = text;
  return el;
}

export function createFingerboard(): SVGSVGElement {
  return shape('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img' }) as SVGSVGElement;
}

/**
 * Dibuja el diapasón visto por quien toca: la cejilla arriba y la cuerda más grave a la izquierda.
 * Marca la cuerda y el punto donde va el dedo. Las distancias siguen la proporción real de una
 * cuerda (cada semitono queda algo más junto que el anterior), pero son orientativas.
 */
export function drawFingerboard(
  svg: SVGSVGElement,
  profile: InstrumentProfile,
  fingering: Fingering | null,
  stringNames: string[],
): void {
  const strings = profile.strings ?? [];
  const board = profile.fingerboard ?? { fingers: [], guides: [] };
  // Se ve la primera posición; si la nota está más arriba, el dibujo se alarga hasta ella.
  const span = Math.max(board.fingers.length, (fingering?.semitones ?? 0) + 1);
  const y = (semitones: number) =>
    NUT + ((BOTTOM - NUT - 12) * (1 - 2 ** (-semitones / 12))) / (1 - 2 ** (-span / 12));
  const x = (string: number) =>
    strings.length > 1 ? LEFT + (string * (RIGHT - LEFT)) / (strings.length - 1) : WIDTH / 2;

  const parts: SVGElement[] = [
    shape('rect', {
      class: 'board',
      x: LEFT - 12,
      y: NUT,
      width: RIGHT - LEFT + 24,
      height: BOTTOM - NUT,
      rx: 3,
    }),
    // Guías de los dedos, como las cintas que se pegan en el diapasón de un principiante.
    ...board.guides.map((semitones) =>
      shape('line', {
        class: 'guide',
        x1: LEFT - 12,
        x2: RIGHT + 12,
        y1: y(semitones),
        y2: y(semitones),
      }),
    ),
    shape('line', { class: 'nut', x1: LEFT - 12, x2: RIGHT + 12, y1: NUT, y2: NUT }),
  ];
  strings.forEach((_, i) => {
    const active = fingering?.string === i;
    parts.push(
      shape('line', {
        class: active ? 'string active' : 'string',
        x1: x(i),
        x2: x(i),
        y1: NUT,
        y2: BOTTOM,
        'stroke-width': 2.4 - (1.4 * i) / Math.max(1, strings.length - 1), // las graves, más gruesas
      }),
      shape('text', { class: active ? 'name active' : 'name', x: x(i), y: 12 }, stringNames[i]),
    );
  });
  if (fingering) {
    const open = fingering.finger === 0;
    const cx = x(fingering.string);
    const cy = open ? NUT - 14 : y(fingering.semitones);
    parts.push(
      shape('circle', { class: open ? 'dot open' : 'dot', cx, cy, r: 9 }),
      shape(
        'text',
        { class: open ? 'finger open' : 'finger', x: cx, y: cy + 4.5 },
        String(fingering.finger ?? ''),
      ),
    );
  }
  svg.replaceChildren(...parts);
}
