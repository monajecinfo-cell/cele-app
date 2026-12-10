// Service worker : garde l'application disponible même sans réseau.
const VERSION = "cele-v3";
const COQUILLE = [
  "./", "./index.html", "./app.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png", "./icons/logo-hd.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Bibliothèques Firebase : on les garde en cache une fois téléchargées
  if (url.hostname === "www.gstatic.com") {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((rep) => {
      const copie = rep.clone(); caches.open(VERSION).then((c) => c.put(req, copie)); return rep;
    })));
    return;
  }

  // Fichiers de l'application : réponse immédiate depuis le cache, mise à jour en arrière-plan
  if (url.origin === self.location.origin) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const enCache = await c.match(req, { ignoreSearch: true }) ||
        (req.mode === "navigate" ? await c.match("./index.html") : undefined);
      const reseau = fetch(req).then((rep) => { if (rep.ok) c.put(req, rep.clone()); return rep; }).catch(() => enCache);
      return enCache || reseau;
    }));
  }
  // Tout le reste (base de données Firebase) passe directement.
});
