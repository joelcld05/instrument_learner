# Atril Abierto

App web libre y gratuita para aprender a tocar leyendo pentagrama. Ves una partitura, tocas nota a
nota y el programa reconoce cada nota por el micrófono. Empieza con violín; la base está pensada
para añadir más instrumentos.

- Sin servidor, sin cuentas y sin analítica: el audio y tus archivos no salen de tu dispositivo.
- Todas las lecciones y partituras son MusicXML.
- Interfaz en español, preparada para traducirse, con tema claro u oscuro según tu sistema.

> **Estado: fase 1 (primera versión), sin publicar.** El reconocimiento solo se ha comprobado con audio
> sintético (tonos con armónicos, ruido y vibrato). **Todavía no está validado con violines
> reales.** La meta es reconocer el 95 % o más de las notas sueltas; ver
> [Cómo probar con un violín](#cómo-probar-con-un-violín).

## Qué hace ahora

- Once lecciones de violín: nivel 1 (cuerdas al aire) y nivel 2 (primera posición, escalas de Re,
  La y Sol mayor, y una melodía en cada tonalidad).
- Afinador: detecta la cuerda o la eliges tú, y dice si hay que tensarla o aflojarla.
- Biblioteca local: las partituras que subes se guardan en el navegador (IndexedDB) hasta que las
  quites. Los ajustes también se recuerdan, por instrumento.
- App instalable que funciona sin conexión después de abrirla una vez.
- Estudiar una partitura propia (`.musicxml`, `.xml` o `.mxl`), eligiendo la parte si hay varias.
- Modo nota a nota: marca la nota actual, la pone en verde con una marca al acertar y avanza.
- Indicador de nota detectada, cents y texto «alta», «baja» o «afinada».
- Empezar, pausar, reiniciar y saltar nota.
- Nota sostenida: cada nota hay que mantenerla afinada y sin oscilar durante su duración escrita, al
  tempo que elijas (60 negras por minuto por defecto). Una barra muestra cuánto falta. Se puede
  desactivar en «Ajustes».
- Diapasón: un dibujo de las cuerdas marca en qué cuerda y dónde poner el dedo para la nota
  actual (primera posición). Es una sugerencia y se puede ocultar en «Ajustes».
- Nombres Do-Re-Mi, C-D-E u ocultos. La4 ajustable entre 430 y 450 Hz.
- Panel de diagnóstico (frecuencia, claridad y volumen).
- Grabación de prueba opcional, descargable como WAV más un JSON con las notas esperadas.

El micrófono solo permite comprobar la altura de cada nota. No distingue la cuerda ni el dedo: el
diapasón propone una digitación, pero la app nunca afirma que la que usas sea correcta.

## Cómo ejecutarla

Necesitas Node.js 24 o posterior.

```sh
npm install
npm run dev          # http://localhost:5173
```

El navegador solo deja usar el micrófono en `localhost` o por HTTPS. Para probar desde el móvil o
la tableta, en la misma red wifi:

```sh
npm run dev:https    # muestra una dirección https://192.168.x.x:5173
```

Abre esa dirección en el móvil y acepta el aviso del certificado (es autofirmado y solo sirve para
desarrollo).

Otros comandos:

```sh
npm test             # pruebas automáticas
npm run lint         # estilo y errores comunes (Biome)
npm run build        # comprobación de tipos y compilación en dist/
npm run format       # aplica el formato
```

### Instalarla y usarla sin conexión

El modo sin conexión solo está en la versión compilada, no en `npm run dev`:

```sh
npm run build
npm run preview      # http://localhost:4173
```

En Chrome o Edge aparece el botón de instalar en la barra de direcciones. Para instalarla en un móvil
hay que servir la carpeta `dist/` por HTTPS con un certificado válido (el autofirmado de `dev:https`
no basta); vale cualquier alojamiento estático, también dentro de una subcarpeta. Una versión nueva
se activa al cerrar todas las pestañas o ventanas de la app y volver a abrirla.

## Cómo probar con un violín

1. Abre la app, despliega «Grabación de prueba» y marca «Grabar mientras practico».
2. Pulsa «Empezar» y toca la lección entera. Si una nota no avanza, pulsa «Saltar nota» y sigue.
3. Al terminar (o al pausar) descarga el audio (WAV) y las notas esperadas (JSON).
4. Evalúa la grabación:

   ```sh
   node tools/evaluate.ts prueba-violin-….wav prueba-violin-….json
   ```

   El informe indica qué notas se reconocen y el porcentaje de acierto. Usa el mismo detector y la
   misma lógica que la app, así que sirve para ajustar parámetros y repetir la prueba sin volver a
   tocar.

Conviene grabar en condiciones distintas: móvil y ordenador, cerca y lejos del micrófono, arcos
largos y cortos, con y sin vibrato, y notas en las cuatro cuerdas y en posiciones altas. Si
compartes una grabación en una incidencia, recuerda que es audio de tu casa: revísala antes.

## Cómo está hecho

TypeScript estricto, Vite y Vitest, sin framework de interfaz. Los iconos son SVG propios definidos en
`index.html`. La lógica no depende de la interfaz
y ningún módulo contiene valores propios del violín: todos reciben el perfil del instrumento activo.

| Carpeta           | Qué hace                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `src/instruments` | Un perfil de datos por instrumento: registro, claves, transposición, cuerdas y parámetros de detección. |
| `src/audio`       | Micrófono (AudioWorklet), detección de frecuencia, claridad y volumen, y lectura y escritura de WAV.    |
| `src/score`       | Lee MusicXML y genera la secuencia de notas esperadas, con avisos.                                      |
| `src/matcher`     | Máquina de estados que compara lo tocado con lo esperado.                                               |
| `src/ui`          | Partitura, indicador de afinación y controles.                                                          |
| `src/lessons`     | Lecciones como archivos de datos.                                                                       |
| `src/core`        | Conversión entre frecuencia, nota y cents, y nombres de nota.                                           |
| `src/i18n`        | Textos de la interfaz.                                                                                  |
| `tools`           | Evaluador de grabaciones.                                                                               |
| `src/tuner`       | Lógica del afinador.                                                                                    |
| `src/storage`     | Ajustes y biblioteca guardados en el dispositivo.                                                       |

El nombre de la aplicación es provisional y se define solo en `src/config.ts`.

### Cómo se reconoce una nota

- El AudioWorklet solo captura muestras. El análisis usa el algoritmo de McLeod (biblioteca
  `pitchy`) sobre una ventana deslizante y es el mismo código en la app, en las pruebas y en el
  evaluador.
- Se descartan las lecturas con poca claridad, poco volumen o fuera del registro del instrumento.
- Con «Sostener cada nota» activado (por defecto), una nota cuenta cuando todas sus lecturas se
  mantienen dentro de la tolerancia (±35 cents) durante el 80 % de su duración escrita al tempo
  elegido. Si se desafina, oscila más de la tolerancia o se corta, el tiempo vuelve a empezar. Un
  fallo suelto del detector no lo interrumpe.
- Con esa opción desactivada basta el tiempo de nota estable (120 ms) y se usa la altura media, que
  suaviza el vibrato.
- Dos notas iguales seguidas exigen un nuevo ataque: un silencio breve o una caída y subida de
  volumen. Una nota sostenida no completa las dos.
- Los sonidos breves de transición no cuentan como error, y un salto de octava suelto del detector
  se descarta.
- Se compara siempre la nota que suena y se muestra la escrita. Si el MusicXML ya indica la
  transposición (`<transpose>`), se usa esa y no la del perfil.

### Límites conocidos

- No validado con instrumentos reales. Los parámetros de `src/instruments/violin.ts` son valores de
  partida.
- En lo más agudo del violín (cerca de La7) el detector se desvía hasta unos 6 cents con audio
  sintético.
- No se desarrollan los saltos D.C., D.S., Coda ni Fine (se avisa). Sí las repeticiones y las
  casillas de primera y segunda vez.
- No se admite MusicXML `score-timewise`.
- En acordes, dobles cuerdas y voces simultáneas solo se pide la nota más aguda (se avisa).
- El diapasón propone siempre la digitación más sencilla de primera posición (cuerda al aire antes
  que cuarto dedo) y no lee las digitaciones escritas en el MusicXML. Más arriba de la primera
  posición marca el punto en la cuerda, sin dedo. Las distancias son orientativas.
- No se guarda el progreso. No hay ritmo ni metrónomo.
- La biblioteca vive solo en ese navegador: borrar los datos del sitio la elimina, y algunos
  navegadores pueden vaciarla si falta espacio o pasas mucho tiempo sin abrir la app. Conserva los
  archivos originales.
- Las lecciones no las ha revisado todavía un profesor.

## Hoja de ruta

1. **Primera versión (hecha, pendiente de validar con violín real):** niveles 1 y 2, afinador,
   biblioteca local, app instalable y uso sin conexión.
2. **Práctica:** ritmo, metrónomo, bucles por compases, velocidad, progreso e importación MIDI.
3. **Niveles 3 a 5** del recorrido de violín, con estudios de dominio público.
4. **Avanzado:** dobles cuerdas, importación experimental de `.mscz` y PDF, y editor de lecciones.
5. **Más instrumentos:** viola y violonchelo; después flauta, clarinete, saxofón y trompeta; y
   guitarra y piano con melodías de una nota.

Cada instrumento nuevo necesita grabaciones reales de prueba y lecciones revisadas por un profesor
antes de publicarse.

## Contenido y licencias

- Código y lecciones: licencia [MIT](LICENSE).
- Las lecciones de `src/lessons` son ejercicios escritos para este proyecto. Solo se acepta música
  creada para el proyecto o de dominio público, indicando la obra y la edición de origen. No se
  copia material de métodos con derechos, como el método Suzuki.
- Dependencias: [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay)
  (BSD-3-Clause), [pitchy](https://github.com/ianprime0509/pitchy) (MIT) y
  [fflate](https://github.com/101arrowz/fflate) (MIT).

¿Quieres colaborar? Lee [CONTRIBUTING.md](CONTRIBUTING.md).
