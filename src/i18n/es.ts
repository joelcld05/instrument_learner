// Textos de la interfaz en español. Para traducir: copia este archivo (p. ej. `en.ts`),
// traduce los valores y regístralo en `index.ts`. Las claves no se traducen.
export const es = {
  'instrument.violin': 'Violín',

  'lesson.choose': 'Elige qué tocar',
  'lesson.level': 'Nivel {level}',
  'file.label': 'Subir partitura',
  'file.formats': 'Archivos MusicXML: .musicxml, .xml o .mxl',
  'dialog.close': 'Cerrar',
  'library.title': 'Mi biblioteca',
  'library.remove': 'Quitar «{name}» de la biblioteca',
  'library.confirm': '¿Quitar «{name}» de tu biblioteca? El archivo original no se borra.',
  'library.notSaved':
    'El navegador no ha podido guardar la partitura. Puedes estudiarla ahora, pero no seguirá aquí la próxima vez.',
  'library.error': 'No se ha podido quitar la partitura.',

  'view.label': 'Sección',
  'view.practice': 'Practicar',
  'view.tuner': 'Afinador',

  'tuner.start': 'Empezar a afinar',
  'tuner.stop': 'Parar',
  'tuner.auto': 'Detectar cuerda',
  'tuner.strings': 'Cuerda',
  'tuner.play': 'Toca una cuerda al aire',
  'tunerStatus.inTune': 'Afinada',
  'tunerStatus.high': 'Alta: afloja la cuerda',
  'tunerStatus.low': 'Baja: tensa la cuerda poco a poco',

  'part.label': 'Parte',
  'score.untitled': 'Sin título',

  'control.start': 'Empezar',
  'control.resume': 'Continuar',
  'control.pause': 'Pausar',
  'control.restart': 'Reiniciar',
  'control.skip': 'Saltar nota',

  'progress.position': 'Nota {current} de {total}',
  'progress.errors': 'Errores: {count}',
  'progress.label': 'Avance de la lección',
  'progress.finished': 'Has terminado: {hits} de {total} notas reconocidas.',
  'progress.empty': 'Elige una lección o sube una partitura.',

  'tuner.expected': 'Toca',
  'tuner.detected': 'Suena',
  'tuner.cents': '{cents} cents',
  'tuner.hold': 'Sostén la nota',
  'tuning.inTune': 'Afinada',
  'tuning.high': 'Alta',
  'tuning.low': 'Baja',
  'tuning.otherHigh': 'Otra nota, más aguda',
  'tuning.otherLow': 'Otra nota, más grave',

  'fingerboard.open': 'Cuerda {string} al aire',
  'fingerboard.finger': 'Cuerda {string}, dedo {finger}',
  'fingerboard.high': 'Cuerda {string}, más arriba de la primera posición',
  'fingerboard.note': 'Digitación sugerida. La app no comprueba la cuerda ni el dedo.',

  'settings.title': 'Ajustes',
  'settings.display': 'En pantalla',
  'settings.practice': 'Práctica',
  'settings.tuning': 'Afinación',
  'settings.names': 'Nombres de las notas',
  'names.solfege': 'Do-Re-Mi',
  'names.letters': 'C-D-E',
  'names.hidden': 'Ocultos',
  'settings.a4': 'La4 (Hz)',
  'settings.tolerance': 'Tolerancia (± cents)',
  'settings.stable': 'Nota estable mínima (ms)',
  'settings.sustain': 'Sostener cada nota toda su duración',
  'settings.fingerboard': 'Mostrar cuerda y dedo',
  'settings.tempo': 'Tempo (negras por minuto)',

  'diagnostics.title': 'Diagnóstico',
  'diagnostics.frequency': 'Frecuencia',
  'diagnostics.clarity': 'Claridad',
  'diagnostics.volume': 'Volumen',
  'diagnostics.idle': 'Pulsa «Empezar» para ver las lecturas del micrófono.',

  'record.title': 'Grabación de prueba',
  'record.option': 'Grabar mientras practico',
  'record.help':
    'Sirve para comprobar el reconocimiento con tu instrumento. El audio se queda en tu dispositivo: solo se guarda si lo descargas.',
  'record.recording': 'Grabando… {seconds} s',
  'record.ready': 'Grabación lista: {seconds} s.',
  'record.full': 'La grabación ha llegado al máximo de {seconds} s.',
  'record.wav': 'Audio (WAV)',
  'record.json': 'Notas esperadas (JSON)',

  'mic.insecure':
    'El navegador solo permite usar el micrófono en páginas seguras (HTTPS) o en localhost.',
  'mic.denied':
    'No hay permiso para usar el micrófono. Actívalo en los ajustes del navegador para esta página y vuelve a pulsar «Empezar».',
  'mic.missing': 'No se ha encontrado ningún micrófono.',
  'mic.error': 'No se ha podido abrir el micrófono.',
  'mic.noSound':
    'No se detecta ninguna nota. Acerca el instrumento al micrófono y comprueba que el navegador usa el micrófono correcto.',

  'error.tooLarge': 'El archivo es demasiado grande.',
  'error.badMxl': 'El archivo .mxl está dañado o no contiene una partitura.',
  'error.notXml': 'El archivo no es un XML válido.',
  'error.entities': 'El archivo declara entidades XML y no se abre por seguridad.',
  'error.timewise':
    'La partitura usa el formato «score-timewise», que todavía no se admite. Expórtala como MusicXML normal (partwise).',
  'error.notMusicXml': 'El archivo no es una partitura MusicXML.',
  'error.noNotes': 'La partitura no tiene notas que se puedan estudiar.',
  'error.render': 'No se ha podido dibujar la partitura.',

  'warning.grace': 'Notas de adorno omitidas: {count}.',
  'warning.chords':
    'Acordes o dobles cuerdas: {count}. Solo se pide la nota más aguda de cada uno.',
  'warning.unpitched': 'Notas sin altura definida omitidas: {count}.',
  'warning.outOfRange': 'Notas fuera del registro del instrumento: {count}.',
  'warning.clef': 'La parte usa una clave que no es habitual en este instrumento.',
  'warning.jumps':
    'No se desarrollan los saltos D.C., D.S., Coda ni Fine: se sigue el orden escrito.',
  'warning.truncated': 'La partitura es muy larga: solo se estudian las primeras {count} notas.',

  'note.fingering':
    'El micrófono solo comprueba la altura de cada nota. No puede saber qué cuerda ni qué dedo usas.',
  'note.privacy': 'Sin cuentas ni servidor: el audio y tus archivos no salen de este dispositivo.',
} as const;
