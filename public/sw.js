// JoyTune — service worker: app shell em cache para funcionar offline.
const VERSION = 'joytune-v5.4.0';
const SHELL = [
  './', './css/app.css', './manifest.webmanifest',
  './js/audio.js', './js/bus.js', './js/config.js', './js/fretboard.js', './js/guitar.js', './js/input.js', './js/main.js', './js/mapping.js', './js/music.js', './js/recorder.js', './js/rhythm.js', './js/sounds.js', './js/theory.js', './js/ui/harmony.js', './js/ui/install.js', './js/ui/knob.js', './js/ui/mixer.js', './js/ui/schematic.js', './js/ui/settings.js', './js/ui/shell.js', './js/ui/touchpad.js', './js/util.js', './js/worklets/looper.js', './js/worklets/master.js', './js/worklets/strings.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/icon.svg',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// waitUntil mantém o service worker vivo até a troca terminar; sem ele, o navegador às vezes o encerra antes e o
// botão Atualizar não faz nada.
self.addEventListener('message', e => { if (e.data === 'skipWaiting') e.waitUntil(self.skipWaiting()); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Navegação: abre na hora pelo cache desta versão (HTML, CSS e JS sempre da mesma versão).
  // Versão nova chega por um service worker novo, que o app oferece com o aviso "Nova versão disponível".
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('./').then(hit => hit || fetch(req)).catch(() => fetch(req)));
    return;
  }
  // Demais arquivos: cache primeiro, rede como reserva.
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return r;
  })));
});
