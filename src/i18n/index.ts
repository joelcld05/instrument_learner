import { es } from './es.ts';

export type MessageKey = keyof typeof es;

/** Idioma de la interfaz. Con más traducciones, aquí se elegiría según el navegador. */
export const LANGUAGE = 'es';
const messages: Record<MessageKey, string> = es;

export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return messages[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}

/** Elige el texto de un dato traducible, p. ej. el título de una lección: { es: '…', en: '…' }. */
export function localized(text: Record<string, string>): string {
  return text[LANGUAGE] ?? text.es ?? Object.values(text)[0] ?? '';
}
