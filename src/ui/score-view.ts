import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { type ExpectedNote, parseXml, TICKS_PER_QUARTER } from '../score/musicxml.ts';

const SVG = 'http://www.w3.org/2000/svg';

type NoteState = 'current' | 'done' | 'pending';

/** Dibuja la partitura con OSMD y marca la nota actual y las acertadas. */
export function createScoreView(container: HTMLElement) {
  let notes: ExpectedNote[] = [];
  /** Elementos dibujados de cada nota esperada (varios si hay notas ligadas). */
  let drawn: SVGGElement[][] = [];
  let current = -1;
  let done: ReadonlySet<number> = new Set();
  let marks: SVGElement[] = [];

  const osmd = new OpenSheetMusicDisplay(container, {
    backend: 'svg',
    autoResize: true,
    drawTitle: false,
    drawSubtitle: false,
    drawComposer: false,
    drawCredits: false,
    drawPartNames: false,
    disableCursor: true,
    // Cada dibujo (también al cambiar el ancho) crea elementos nuevos: hay que volver a enlazarlos.
    onRender: () => {
      link();
      paint();
    },
  });

  /** Enlaza cada nota esperada con su dibujo por compás, posición y altura escrita. */
  function link(): void {
    const byKey = new Map<string, SVGGElement>();
    for (const staves of osmd.GraphicSheet?.MeasureList ?? []) {
      for (const measure of staves ?? []) {
        for (const entry of measure?.staffEntries ?? []) {
          for (const voiceEntry of entry.graphicalVoiceEntries) {
            for (const graphical of voiceEntry.notes) {
              const note = graphical.sourceNote;
              if (note.isRest() || note.IsGraceNote) continue;
              const element = (
                graphical as { getSVGGElement?: () => SVGGElement | undefined }
              ).getSVGGElement?.();
              if (!element) continue;
              const ticks = Math.round(
                note.ParentVoiceEntry.Timestamp.RealValue * 4 * TICKS_PER_QUARTER,
              );
              const place = `${note.SourceMeasure.measureListIndex}|${ticks}`;
              byKey.set(`${place}|${note.halfTone + 12}`, element); // halfTone de OSMD = MIDI − 12
              if (!byKey.has(place)) byKey.set(place, element);
            }
          }
        }
      }
    }
    drawn = notes.map((note) =>
      note.refs.flatMap((ref) => {
        const place = `${ref.measure}|${ref.onsetTicks}`;
        return byKey.get(`${place}|${ref.midi}`) ?? byKey.get(place) ?? [];
      }),
    );
  }

  function paint(): void {
    for (const mark of marks) mark.remove();
    marks = [];
    // En una repetición la misma nota dibujada vale por varias esperadas: manda la que se toca
    // ahora; si no, la próxima vez que toque (pendiente); si no, cómo quedó la última vez.
    const states = new Map<SVGGElement, NoteState>();
    drawn.forEach((elements, index) => {
      for (const element of elements) {
        if (index === current) states.set(element, 'current');
        else if (index < current) states.set(element, done.has(index) ? 'done' : 'pending');
        else if (states.get(element) !== 'current') states.set(element, 'pending');
      }
    });
    for (const [element, state] of states) {
      element.classList.toggle('note-current', state === 'current');
      element.classList.toggle('note-done', state === 'done');
      if (state === 'pending' || !element.parentNode) continue;
      // Además del color: un recuadro en la nota actual y una marca en las acertadas.
      const box = element.getBBox();
      const mark = document.createElementNS(SVG, state === 'current' ? 'rect' : 'text');
      if (state === 'current') {
        mark.setAttribute('x', String(box.x - 5));
        mark.setAttribute('y', String(box.y - 5));
        mark.setAttribute('width', String(box.width + 10));
        mark.setAttribute('height', String(box.height + 10));
        mark.setAttribute('rx', '5');
      } else {
        mark.setAttribute('x', String(box.x + box.width / 2));
        mark.setAttribute('y', String(box.y + box.height + 16));
        mark.setAttribute('text-anchor', 'middle');
        mark.textContent = '✓';
      }
      mark.setAttribute('class', state === 'current' ? 'note-box' : 'note-check');
      element.parentNode.insertBefore(mark, element);
      marks.push(mark);
    }
  }

  return {
    /** Dibuja un MusicXML de una sola parte y lo enlaza con sus notas esperadas. */
    async show(xml: string, expected: ExpectedNote[]): Promise<void> {
      notes = expected;
      current = -1;
      done = new Set();
      // Se entrega un documento ya analizado: el archivo nunca se inserta como HTML.
      await osmd.load(parseXml(xml));
      osmd.render();
    },
    setProgress(index: number, doneNotes: ReadonlySet<number>, scroll = false): void {
      current = index;
      done = doneNotes;
      paint();
      if (scroll)
        drawn[index]?.[0]?.scrollIntoView({
          block: 'center',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
    },
  };
}
