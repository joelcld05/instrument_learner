import { createDetector } from '../audio/detector.ts';
import { type Mic, openMic } from '../audio/mic.ts';
import {
  freqToMidi,
  midiToFreq,
  midiToSpelling,
  type NoteNaming,
  noteName,
} from '../core/pitch.ts';
import { t } from '../i18n/index.ts';
import type { InstrumentProfile } from '../instruments/types.ts';
import {
  createStringTuner,
  TUNER_TOLERANCE_CENTS,
  type TunerState,
  tunerProfile,
} from '../tuner/string-tuner.ts';
import { icon, STATUS_ICONS, setLabel } from './icon.ts';

/** Sin sonido durante este tiempo se olvida lo anterior: lo siguiente es otra pulsación. */
const NEW_SOUND_MS = 300;
/** La lectura sigue a la vista un momento: una cuerda pulsada se apaga enseguida. */
const KEEP_MS = 2500;

interface Options {
  profile: InstrumentProfile;
  a4: () => number;
  naming: () => NoteNaming;
  onError: (error: unknown) => void;
}

/** Vista del afinador. Usa su propio micrófono, que solo está abierto mientras se afina. */
export function createTunerPanel(root: HTMLElement, options: Options) {
  const { profile } = options;
  const find = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const el = {
    strings: find('#tuner-strings'),
    toggle: find<HTMLButtonElement>('#tuner-toggle'),
    note: find('#tuner-note'),
    zone: find('.zone'),
    needle: find('.needle'),
    cents: find('#tuner-cents'),
    status: find('#tuner-status'),
  };
  const tuner = createStringTuner(profile.strings);
  let chosen: number | null = null;
  let mic: Mic | null = null;
  /** Lo que ha pedido el usuario: el permiso del micrófono puede llegar cuando ya se ha ido. */
  let wanted = false;
  let state: TunerState | null = null;
  let lastVoiced = 0;

  el.zone.style.left = `${50 - TUNER_TOLERANCE_CENTS}%`;
  el.zone.style.width = `${2 * TUNER_TOLERANCE_CENTS}%`;

  /** Nombre escrito de una nota que suena. Al afinar siempre se muestra. */
  const nameOf = (sounding: number) => {
    const naming = options.naming();
    return noteName(
      midiToSpelling(sounding - profile.transposition),
      naming === 'hidden' ? 'solfege' : naming,
    );
  };

  function renderStrings(): void {
    const choices = [null, ...(profile.strings ?? [])];
    el.strings.hidden = choices.length < 2;
    el.strings.replaceChildren(
      ...choices.map((string) => {
        const button = document.createElement('button');
        button.type = 'button';
        if (string === null) {
          button.append(icon('mic'), t('tuner.auto'));
        } else {
          const name = document.createElement('strong');
          name.textContent = nameOf(string);
          const hertz = document.createElement('small');
          hertz.textContent = `${midiToFreq(string, options.a4()).toFixed(1)} Hz`;
          button.append(name, hertz);
        }
        button.setAttribute('aria-pressed', String(string === chosen));
        button.addEventListener('click', () => {
          chosen = string;
          tuner.reset();
          state = null;
          for (const other of el.strings.children) {
            other.setAttribute('aria-pressed', String(other === button));
          }
          render();
        });
        return button;
      }),
    );
  }

  function render(): void {
    setLabel(el.toggle, wanted ? 'pause' : 'mic', t(wanted ? 'tuner.stop' : 'tuner.start'));
    const target = state?.target ?? chosen;
    el.note.textContent = target === null ? '—' : nameOf(target);
    el.note.classList.toggle('idle', target === null);
    el.needle.hidden = !state;
    if (!state) {
      el.cents.textContent = '';
      setLabel(el.status, 'music', mic ? t('tuner.play') : '');
      delete el.status.dataset.status;
      return;
    }
    const cents = Math.round(state.cents);
    el.cents.textContent = t('tuner.cents', {
      cents: `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${Math.abs(cents)}`,
    });
    setLabel(el.status, STATUS_ICONS[state.status], t(`tunerStatus.${state.status}`));
    el.status.dataset.status = state.status;
    el.needle.style.left = `${50 + Math.max(-50, Math.min(50, state.cents))}%`;
  }

  function animate(): void {
    if (!mic) return;
    render();
    requestAnimationFrame(animate);
  }

  async function start(): Promise<void> {
    wanted = true;
    render();
    try {
      let detector: ReturnType<typeof createDetector> | null = null;
      const opened = await openMic((block) =>
        detector?.push(block, (reading) => {
          if (reading.voiced) {
            if (reading.t - lastVoiced > NEW_SOUND_MS) tuner.reset();
            lastVoiced = reading.t;
            state = tuner.push(freqToMidi(reading.freq, options.a4()), chosen);
          } else if (reading.t - lastVoiced > KEEP_MS) {
            state = null;
          }
        }),
      );
      if (!wanted || mic) return opened.close();
      detector = createDetector(opened.sampleRate, tunerProfile(profile));
      mic = opened;
      lastVoiced = 0;
      requestAnimationFrame(animate);
    } catch (error) {
      if (wanted) options.onError(error);
      stop();
    }
  }

  function stop(): void {
    wanted = false;
    mic?.close();
    mic = null;
    tuner.reset();
    state = null;
    render();
  }

  el.toggle.addEventListener('click', () => (wanted ? stop() : void start()));
  renderStrings();
  render();

  return {
    stop,
    /** Vuelve a escribir nombres y frecuencias tras cambiar los ajustes. */
    refresh(): void {
      renderStrings();
      render();
    },
  };
}
