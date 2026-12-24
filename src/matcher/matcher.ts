import type { DetectionParams } from '../instruments/types.ts';

/** Una lectura del detector: altura que suena en MIDI con decimales, o null si no hay nota clara. */
export interface Frame {
  t: number;
  midi: number | null;
  db: number;
}

export type MatchEvent =
  | { type: 'hit'; index: number; t: number; cents: number }
  | { type: 'miss'; index: number; t: number; playedMidi: number }
  | { type: 'finished'; t: number };

/** Lecturas más lejos que esto (en semitonos) de la nota en curso pertenecen a otra nota. */
const SAME_NOTE = 0.7;
/** Lecturas seguidas en otra altura que hacen falta para aceptar el cambio de nota.
 *  Con menos se descartan como fallo del detector (p. ej. un salto de octava suelto). */
const CHANGE_FRAMES = 3;

/** Tiempo que hay que sostener una nota de `quarters` negras a `tempo` negras por minuto. */
export function holdMs(quarters: number, tempo: number, params: DetectionParams): number {
  return ((quarters * 60_000) / tempo) * params.holdFraction;
}

/** Un tramo de sonido continuo en la misma nota. */
interface Segment {
  start: number;
  /** Desde cuándo está afinada sin interrupción, o null si ahora no lo está. */
  steadySince: number | null;
  /** Cuánto lleva sostenida la nota esperada (ms). */
  held: number;
  /** Lecturas de los últimos `stableMs`: su media suaviza el vibrato. */
  recent: { t: number; midi: number }[];
  /** Ya completó una nota: no puede completar otra ni contar como error. */
  consumed: boolean;
  /** Qué nota esperada completó. */
  hitIndex: number | null;
  /** Altura de referencia una vez consumido, para notar que la nota cambia aunque sea deslizando. */
  anchor: number;
  missed: boolean;
  peakDb: number;
  dipDb: number | null;
}

/**
 * Máquina de estados del modo nota a nota. Compara alturas que suenan; no sabe nada del
 * instrumento salvo los parámetros que recibe. `params` se lee en cada lectura, así que puede
 * cambiarse sobre la marcha.
 *
 * `noteHoldMs` da el tiempo que hay que sostener cada nota (su duración escrita al tempo elegido).
 * Solo se usa si `params.sustain` está activo; el mínimo es siempre `params.stableMs`.
 */
export function createMatcher(
  expectedMidi: readonly number[],
  params: DetectionParams,
  noteHoldMs?: (index: number) => number,
) {
  let index = 0;
  let segment: Segment | null = null;
  let outliers: Frame[] = [];
  let lastVoiced = Number.NEGATIVE_INFINITY;

  const begin = (t: number, midi: number, db: number): Segment => ({
    start: t,
    steadySince: null,
    held: 0,
    recent: [{ t, midi }],
    consumed: false,
    hitIndex: null,
    anchor: midi,
    missed: false,
    peakDb: db,
    dipDb: null,
  });

  const mean = (s: Segment) => s.recent.reduce((sum, r) => sum + r.midi, 0) / s.recent.length;

  /** Mediana de las tres últimas lecturas: quita un fallo suelto del detector sin promediar
   *  una oscilación real, que es justo lo que el modo sostenido debe notar. */
  const latest = (s: Segment) => {
    const last = s.recent
      .slice(-3)
      .map((r) => r.midi)
      .sort((a, b) => a - b);
    return last[last.length >> 1];
  };

  const required = () => Math.max(params.stableMs, params.sustain ? (noteHoldMs?.(index) ?? 0) : 0);

  /** ¿Vuelve a subir el volumen tras una caída? Así suena un nuevo ataque de la misma nota. */
  function reattacked(s: Segment, db: number): boolean {
    s.peakDb = Math.max(s.peakDb, db);
    if (s.dipDb === null) {
      if (db <= s.peakDb - params.reattackDipDb) s.dipDb = db;
      return false;
    }
    s.dipDb = Math.min(s.dipDb, db);
    return db >= s.dipDb + params.reattackDipDb;
  }

  function push(frame: Frame): MatchEvent[] {
    if (index >= expectedMidi.length) return [];
    const { t, midi, db } = frame;
    if (midi === null) {
      if (t - lastVoiced >= params.reattackGapMs) {
        segment = null;
        outliers = [];
      }
      return [];
    }
    lastVoiced = t;

    if (!segment) {
      segment = begin(t, midi, db);
    } else if (Math.abs(midi - (segment.consumed ? segment.anchor : mean(segment))) > SAME_NOTE) {
      if (outliers.length && Math.abs(midi - (outliers[0].midi as number)) > SAME_NOTE)
        outliers = [];
      outliers.push(frame);
      if (outliers.length < CHANGE_FRAMES) return [];
      segment = begin(outliers[0].t, outliers[0].midi as number, db);
      for (const o of outliers.slice(1)) segment.recent.push({ t: o.t, midi: o.midi as number });
      outliers = [];
    } else {
      outliers = [];
      if (segment.consumed && reattacked(segment, db)) segment = begin(t, midi, db);
      else segment.recent.push({ t, midi });
    }
    while (segment.recent[0].t < t - params.stableMs) segment.recent.shift();

    if (segment.consumed) return [];
    // Sostenido: cada lectura debe estar afinada y el tiempo se cuenta sin interrupciones.
    // Si no: basta la altura media, que suaviza el vibrato.
    const pitch = params.sustain ? latest(segment) : mean(segment);
    const cents = (pitch - expectedMidi[index]) * 100;
    if (Math.abs(cents) <= params.toleranceCents) {
      segment.steadySince ??= params.sustain ? t : segment.start;
      segment.held = t - segment.steadySince;
      if (segment.held < required()) return [];
      segment.consumed = true;
      segment.hitIndex = index;
      segment.anchor = mean(segment);
      segment.peakDb = db; // el nuevo ataque se mide desde aquí
      const events: MatchEvent[] = [{ type: 'hit', index, t, cents }];
      index++;
      if (index >= expectedMidi.length) events.push({ type: 'finished', t });
      return events;
    }
    // La nota se ha salido de la afinación: hay que volver a sostenerla desde el principio.
    segment.steadySince = null;
    segment.held = 0;
    // Los sonidos breves de transición no llegan a `wrongNoteMs` y no se penalizan.
    if (!segment.missed && t - segment.start >= params.wrongNoteMs) {
      segment.missed = true;
      return [{ type: 'miss', index, t, playedMidi: mean(segment) }];
    }
    return [];
  }

  return {
    push,
    get index() {
      return index;
    },
    /** Altura suavizada de la nota que suena ahora, o null. */
    get pitch(): number | null {
      return segment ? mean(segment) : null;
    },
    /** Índice de la nota ya acertada que sigue sonando, o null. Sirve para no mostrarla como
     *  «otra nota» mientras el alumno la sostiene. */
    get held(): number | null {
      return segment?.hitIndex ?? null;
    },
    /** Cuánto se ha sostenido ya la nota esperada, de 0 a 1. */
    get progress(): number {
      return segment && !segment.consumed ? Math.min(1, segment.held / required()) : 0;
    },
    /** Salta la nota actual sin darla por buena. */
    skip(): void {
      if (index < expectedMidi.length) index++;
    },
    /** Olvida el sonido en curso (al pausar o reanudar). */
    silence(): void {
      segment = null;
      outliers = [];
    },
    reset(): void {
      index = 0;
      segment = null;
      outliers = [];
    },
  };
}

export type Matcher = ReturnType<typeof createMatcher>;
