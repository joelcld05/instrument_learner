# Cómo colaborar

Gracias por tu interés. Puedes ayudar sin programar (lecciones, grabaciones de prueba, traducciones)
o con código.

## Antes de enviar cambios

```sh
npm install
npm run lint
npm test
npm run build
```

Las tres comprobaciones se ejecutan también en GitHub Actions y deben pasar. `npm run format`
aplica el formato automáticamente.

Reglas del proyecto:

- Sin servidor, cuentas ni analítica. El audio y los archivos no salen del dispositivo.
- La lógica (`audio`, `score`, `matcher`) no depende de la interfaz y se prueba sin navegador.
- Ningún módulo contiene valores ni condiciones de un instrumento concreto: todo sale del perfil.
- Los archivos subidos no son de confianza: no se inserta su contenido como HTML y se limitan su
  tamaño y su descompresión.
- No afirmes que algo funciona con instrumentos reales si solo se ha probado con audio sintético.
- Los textos de la interfaz van en `src/i18n/es.ts`, nunca escritos en el código.

## Añadir una lección

No hace falta programar.

1. Escribe la lección en un editor de partituras (por ejemplo MuseScore) y expórtala como MusicXML
   sin comprimir (`.musicxml`). Una sola parte, en la clave del instrumento.
2. Guarda el archivo en `src/lessons/<instrumento>/`, por ejemplo
   `src/lessons/violin/escala-la-mayor.musicxml`.
3. Añade una entrada a `src/lessons/<instrumento>/lessons.json`:

   ```json
   {
     "id": "escala-la-mayor",
     "level": 2,
     "title": { "es": "Escala de La mayor en una octava" },
     "file": "escala-la-mayor.musicxml"
   }
   ```

   `id` es único y no cambia; `level` es el nivel del recorrido; `title` lleva un texto por idioma.
4. Ejecuta `npm test`. Una prueba abre todas las lecciones y falla si alguna tiene notas fuera del
   registro, acordes, adornos u otros avisos.

### Origen de la música

Solo se acepta música **creada para el proyecto** o de **dominio público**. Indícalo dentro del
MusicXML (título, compositor y, en `<rights>`, el origen) y en la descripción del cambio:

- Si la has escrito tú: dilo, y acepta publicarla con la licencia MIT del proyecto.
- Si es de dominio público: indica la obra, el autor y la **edición** de la que la copias. Una obra
  antigua puede estar en una edición moderna con derechos (digitaciones, arcos, revisiones).
- No copies material de métodos con derechos, como el método Suzuki, ni sus arreglos.

Las lecciones de un instrumento deben estar revisadas por un profesor antes de publicarse.

### Niveles de violín

1. Cuerdas al aire.
2. Primera posición y escalas de Re, La y Sol.
3. Alteraciones, ritmo y más tonalidades.
4. Tercera posición y cambios de posición.
5. Posiciones altas, todo el registro y velocidad.

## Añadir un instrumento

1. Crea su perfil en `src/instruments/<id>.ts` siguiendo `violin.ts`. Los campos están descritos en
   `src/instruments/types.ts`:
   - `range`: registro en notas MIDI **que suenan**.
   - `clefs`: claves habituales.
   - `transposition`: semitonos entre la nota escrita y la que suena (un clarinete en Si♭ es `-2`).
     Si un MusicXML ya trae `<transpose>`, manda el archivo.
   - `strings`: cuerdas al aire, si las tiene.
   - `fingerboard`: qué dedo pisa cada semitono en primera posición y dónde van las guías. Con
     `strings` y `fingerboard` la app dibuja el diapasón; sin ellos no lo muestra.
   - `detection`: tolerancia, nota estable, claridad, volumen mínimo y ventana. La ventana debe
     abarcar varios periodos de la nota más grave (unos 40 ms para Sol3, unos 90 ms para un bajo).
   - `polyphonic`: por ahora el motor solo reconoce una nota cada vez.
2. Regístralo en `src/instruments/index.ts` y añade su nombre a `src/i18n/es.ts`
   (`instrument.<id>`).
3. Crea `src/lessons/<id>/lessons.json` con al menos una lección.
4. Añade pruebas con tonos sintéticos en su registro. `tests/fixtures/fake-instrument.ts` es un
   instrumento inventado (transpositor, en clave de fa) que sirve de ejemplo.
5. Si necesitas tocar `audio`, `score`, `matcher` o `ui` para que funcione, es señal de que falta un
   campo en el perfil: añádelo ahí en vez de escribir una condición para el instrumento.

Con más de un instrumento registrado habrá que añadir el selector (al empezar y en ajustes) y
guardar el progreso por instrumento; hoy no existe ninguna de las dos cosas. Los ajustes ya se
guardan por instrumento.

Un instrumento no se publica hasta tener **grabaciones reales de prueba** y lecciones revisadas por
un profesor.

## Grabaciones de prueba

Son la forma de saber si el reconocimiento funciona de verdad. En la app, activa «Grabar mientras
practico», toca una lección y descarga el WAV y el JSON. Después:

```sh
node tools/evaluate.ts grabación.wav grabación.json
```

Al compartir una grabación, indica el instrumento, el dispositivo y el navegador, la distancia al
micrófono y el resultado del evaluador. Es audio de tu entorno: revísalo antes de publicarlo.

## Traducir la interfaz

Copia `src/i18n/es.ts` con el código del idioma (por ejemplo `en.ts`), traduce los valores sin
tocar las claves y regístralo en `src/i18n/index.ts`. Los títulos de las lecciones se traducen en
cada `lessons.json`.
