// Service Worker - Radio Génération 100% DD
const CACHE_NAME = 'rg-v3';
const RADIO_NAME = 'Radio Génération 100% DD';
const RADIO_SUB  = '90.0 FM — Yamoussoukro';

// ── INSTALLATION ──
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png']);
    }).catch(() => {})
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(self.clients.claim());
});

// ── FETCH : laisser passer le flux audio ──
self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (url.includes('radioking.com') || url.includes('radioking.io')) {
    e.respondWith(fetch(e.request.clone()).catch(() => new Response('')));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});

// ── NOTIFICATION ACTIVE (Foreground Service équivalent) ──
let notifTimer = null;
let currentTitle = RADIO_NAME;
let currentArtist = RADIO_SUB;
let isPlaying = false;

async function showRadioNotification(title, artist, playing) {
  if (Notification.permission !== 'granted') return;
  try {
    const regs = await self.registration;
    await self.registration.showNotification(title || RADIO_NAME, {
      body: artist || RADIO_SUB,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'radio-rg-playing',      // remplace la notif précédente
      renotify: false,
      silent: true,
      requireInteraction: true,     // reste visible jusqu'à action
      actions: [
        { action: playing ? 'pause' : 'play',
          title: playing ? '⏸ Pause' : '▶ Lire' },
        { action: 'stop', title: '⏹ Arrêter' }
      ],
      data: { playing }
    });
  } catch(e) {}
}

// ── ACTIONS SUR LA NOTIFICATION ──
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const action = e.action;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      // Envoyer l'action à la page
      clients.forEach(client => client.postMessage({ type: action }));
      // Ouvrir l'app si elle n'est pas ouverte
      if (clients.length === 0) {
        return self.clients.openWindow('/');
      }
      // Mettre l'app au premier plan
      const focused = clients.find(c => c.focused);
      return focused ? focused.focus() : clients[0].focus();
    })
  );
});

// ── MESSAGES depuis la page principale ──
self.addEventListener('message', e => {
  const msg = e.data;

  if (msg === 'ping') {
    if (e.ports && e.ports[0]) e.ports[0].postMessage('pong');
    return;
  }

  if (msg && msg.type === 'playing') {
    isPlaying     = true;
    currentTitle  = msg.title  || RADIO_NAME;
    currentArtist = msg.artist || RADIO_SUB;
    showRadioNotification(currentTitle, currentArtist, true);
    startKeepAlive();
  }

  if (msg && msg.type === 'paused') {
    isPlaying = false;
    showRadioNotification(currentTitle, currentArtist, false);
    stopKeepAlive();
  }

  if (msg && msg.type === 'track') {
    currentTitle  = msg.title  || currentTitle;
    currentArtist = msg.artist || currentArtist;
    if (isPlaying) showRadioNotification(currentTitle, currentArtist, true);
  }

  if (msg && msg.type === 'stopped') {
    isPlaying = false;
    stopKeepAlive();
    self.registration.getNotifications({ tag: 'radio-rg-playing' })
      .then(notifs => notifs.forEach(n => n.close()));
  }
});

// ── KEEP ALIVE : ping toutes les 20s pour garder le SW actif ──
function startKeepAlive() {
  stopKeepAlive();
  notifTimer = setInterval(() => {
    // Rafraîchir la notification pour qu'Android ne la tue pas
    if (isPlaying) showRadioNotification(currentTitle, currentArtist, true);
    // Relancer l'audio si coupé
    self.clients.matchAll().then(clients => {
      clients.forEach(c => c.postMessage({ type: 'keepalive' }));
    });
  }, 20000);
}

function stopKeepAlive() {
  if (notifTimer) { clearInterval(notifTimer); notifTimer = null; }
}
