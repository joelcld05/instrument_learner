import { A4_MAX, A4_MIN, type NoteNaming } from '../core/pitch.ts';

export interface Settings {
  a4: number;
  /** Negras por minuto. */
  tempo: number;
  toleranceCents: number;
  stableMs: number;
  sustain: boolean;
  naming: NoteNaming;
  showFingerboard: boolean;
}

/** Límites de los ajustes numéricos: valen para los controles y para lo que se lee guardado. */
export const LIMITS = {
  a4: [A4_MIN, A4_MAX],
  tempo: [20, 240],
  toleranceCents: [5, 100],
  stableMs: [40, 1000],
} as const;

const NAMINGS: readonly unknown[] = ['solfege', 'letters', 'hidden'] satisfies NoteNaming[];

/** Lo guardado puede ser de otra versión o estar dañado: solo se aceptan valores válidos. */
function isValid(key: string, value: unknown): boolean {
  if (Object.hasOwn(LIMITS, key)) {
    const [min, max] = LIMITS[key as keyof typeof LIMITS];
    return typeof value === 'number' && value >= min && value <= max;
  }
  if (key === 'naming') return NAMINGS.includes(value);
  return (key === 'sustain' || key === 'showFingerboard') && typeof value === 'boolean';
}

const keyFor = (instrumentId: string) => `settings:${instrumentId}`;

/** Ajustes que el usuario ha cambiado para un instrumento. Los demás siguen al perfil. */
export function loadSettings(instrumentId: string): Partial<Settings> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(keyFor(instrumentId)) ?? '{}');
    return Object.fromEntries(
      Object.entries(stored ?? {}).filter(([key, value]) => isValid(key, value)),
    );
  } catch {
    return {}; // JSON dañado o almacenamiento bloqueado por el navegador
  }
}

/** Guarda solo lo que cambia, para que una mejora posterior del perfil llegue al resto. */
export function saveSetting<K extends keyof Settings>(
  instrumentId: string,
  key: K,
  value: Settings[K],
): void {
  try {
    const next = { ...loadSettings(instrumentId), [key]: value };
    localStorage.setItem(keyFor(instrumentId), JSON.stringify(next));
  } catch {
    // Sin almacenamiento, el ajuste vale solo para esta sesión.
  }
}
