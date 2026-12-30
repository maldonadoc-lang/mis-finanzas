// Cambia el número de versión cada vez que modifiques algún archivo,
// así el celular descarga la versión nueva.
const CACHE_NAME = "mis-finanzas-v5";

const archivos = [
  "./",
  "./index.html",
  "./css/estilos.css",
  "./js/app.js",
  "./manifest.json",
  "./img/icono-192.png",
  "./img/icono-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(archivos))
      .then(() => self.skipWaiting())
  );
});

// Borra cachés de versiones anteriores
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(
        claves.filter((c) => c !== CACHE_NAME).map((c) => caches.delete(c))
      ))
      .then(() => self.clients.claim())
  );
});

// Primero intenta la red (para tener lo más nuevo); si no hay internet, usa la caché
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copia = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copia));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
