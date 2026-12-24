import type { InstrumentProfile } from './types.ts';
import { violin } from './violin.ts';

/** Para añadir un instrumento: crea su perfil y añádelo aquí. Ver CONTRIBUTING.md. */
export const instruments: InstrumentProfile[] = [violin];

export function getInstrument(id: string): InstrumentProfile {
  const profile = instruments.find((p) => p.id === id);
  if (!profile) throw new Error(`Instrumento desconocido: ${id}`);
  return profile;
}
