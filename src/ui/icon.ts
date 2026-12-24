const SVG = 'http://www.w3.org/2000/svg';

/** Icono del juego definido en index.html (`<symbol id="i-…">`). Es decorativo: siempre va con texto. */
export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/** Pone icono y texto en un elemento. Se llama en cada fotograma: solo toca la página si cambia. */
export function setLabel(el: HTMLElement, iconName: string, text: string): void {
  const key = `${iconName}|${text}`;
  if (el.dataset.label === key) return;
  el.dataset.label = key;
  el.replaceChildren(...(text ? [icon(iconName), text] : []));
}

export const STATUS_ICONS = {
  inTune: 'check',
  high: 'up',
  low: 'down',
  otherHigh: 'up',
  otherLow: 'down',
} as const;
