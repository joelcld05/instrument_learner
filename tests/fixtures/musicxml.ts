// Ayudas para escribir MusicXML de prueba sin repetir la cabecera.

/** Nota: `note('F', 4, { alter: 1 })`. La duración va en divisiones (1 = negra). */
export function note(
  step: string,
  octave: number,
  extra: {
    alter?: number;
    duration?: number;
    chord?: boolean;
    inner?: string;
    grace?: boolean;
  } = {},
): string {
  const { alter, duration = 1, chord, inner = '', grace } = extra;
  return `<note>${grace ? '<grace/>' : ''}${chord ? '<chord/>' : ''}<pitch><step>${step}</step>${
    alter === undefined ? '' : `<alter>${alter}</alter>`
  }<octave>${octave}</octave></pitch>${grace ? '' : `<duration>${duration}</duration>`}${inner}</note>`;
}

export const rest = (duration = 1) => `<note><rest/><duration>${duration}</duration></note>`;

/** Compás. El primero de cada parte lleva los atributos. */
export function measure(content: string, attributes = ''): string {
  return `<measure>${attributes}${content}</measure>`;
}

export const attributes = (inner = '') =>
  `<attributes><divisions>1</divisions><key><fifths>0</fifths></key>${inner}</attributes>`;

export const TREBLE = '<clef><sign>G</sign><line>2</line></clef>';
export const BASS = '<clef><sign>F</sign><line>4</line></clef>';

/** Partitura con una o varias partes: `score({ P1: [compás, compás], P2: [...] })`. */
export function score(parts: Record<string, string[]>, names: Record<string, string> = {}): string {
  const ids = Object.keys(parts);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>Prueba</work-title></work>
  <part-list>${ids
    .map((id) => `<score-part id="${id}"><part-name>${names[id] ?? id}</part-name></score-part>`)
    .join('')}</part-list>
  ${ids.map((id) => `<part id="${id}">${parts[id].join('')}</part>`).join('')}
</score-partwise>`;
}
