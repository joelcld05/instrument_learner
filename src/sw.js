// Service worker: guarda la app completa para usarla sin conexión. La compilación (vite.config.ts)
// sustituye las dos constantes. Solo se usa en la versión compilada, no en desarrollo.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
// El origen puede estar compartido con otras webs: solo se borran cachés de esta.
const PREFIX = `app:${self.registration.scope}:`;
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  // `reload` evita guardar copias antiguas de la caché HTTP del navegador.
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

// Una versión nueva se activa cuando se cierran las pestañas abiertas con la anterior, así nunca
// se mezclan archivos de dos versiones.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = request.mode === 'navigate' ? './' : request;
      return (await cache.match(key)) ?? fetch(request);
    }),
  );
});
