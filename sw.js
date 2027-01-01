// La app Marea Evolution se retiró el 1-1-2027. Esto quita su copia sin conexión de los móviles que la tenían.
// No toca las marcas (localStorage) ni la copia de Marea Náutica.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.delete('marea-evolution-v05').then(() => self.registration.unregister())));
