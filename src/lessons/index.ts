// Las lecciones son datos: una carpeta por instrumento (con el `id` de su perfil), un
// `lessons.json` con la lista y un archivo MusicXML por lección. Ver CONTRIBUTING.md.

export interface Lesson {
  id: string;
  level: number;
  /** Título por idioma: { "es": "…" }. */
  title: Record<string, string>;
  /** Archivo MusicXML, en la misma carpeta. */
  file: string;
}

const lists = import.meta.glob<Lesson[]>('./*/lessons.json', { eager: true, import: 'default' });
const files = import.meta.glob<string>('./*/*.musicxml', { query: '?raw', import: 'default' });

export function lessonsFor(instrumentId: string): Lesson[] {
  return lists[`./${instrumentId}/lessons.json`] ?? [];
}

export function loadLesson(instrumentId: string, lesson: Lesson): Promise<string> {
  const load = files[`./${instrumentId}/${lesson.file}`];
  if (!load) throw new Error(`Falta el archivo de la lección: ${lesson.file}`);
  return load();
}
