// BrightPro · alertas en el teléfono y la computadora (Web Push) · v3 (ícono "B" en la barra de estado; avisos del admin abren el admin)
const OFFLINE = "bp-offline-v1";
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(OFFLINE).then((c) => c.add("/offline.html")).catch(() => undefined));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// Necesario para que Chrome ofrezca "Instalar app". Solo se encarga de abrir páginas:
// todo se pide a internet como siempre; si no hay conexión, muestra un aviso bonito.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  // Un tropiezo de red se intenta otra vez antes de decir que no hay conexión; y siempre se contesta algo (sin respuesta, el navegador enseña su propio error)
  event.respondWith(fetch(event.request).catch(async () => {
    if (self.navigator.onLine !== false && event.request.method === "GET") {
      await new Promise((r) => setTimeout(r, 400));
      try { return await fetch(event.request.url, { credentials: "include", redirect: "manual" }); } catch (_) { /* de verdad no hay conexión */ }
    }
    return (await caches.match("/offline.html")) || Response.error();
  }));
});

self.addEventListener("push", (event) => {
  let d = { title: "BrightPro", body: "You have a new notification", url: "/dashboard", tag: undefined, count: undefined };
  try { d = { ...d, ...event.data.json() }; } catch (_) { /* texto simple */ }
  // badge = silueta BLANCA con fondo transparente: es lo que Android pinta junto a la hora (la "B").
  // Si fuera a color, Android solo muestra un cuadrito gris/blanco.
  const show = self.registration.showNotification(d.title, {
    body: d.body, icon: "/icon-192.png", badge: "/badge-96.png", tag: d.tag, renotify: true,
    vibrate: [200, 100, 200], data: { url: d.url },
  });
  // Numerito rojo sobre el ícono de la app (iPhone y Android que lo soporten)
  const badge = (async () => {
    try {
      if (!("setAppBadge" in self.navigator)) return;
      if (typeof d.count === "number") return d.count > 0 ? self.navigator.setAppBadge(d.count) : self.navigator.clearAppBadge();
      const open = await self.registration.getNotifications();
      return self.navigator.setAppBadge(Math.max(1, open.length));
    } catch (_) { /* no soportado */ }
  })();
  event.waitUntil(Promise.all([show, badge]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    // Paso 10.8: un aviso del admin abre la ventana del admin (y uno de la app, la de la app)
    const adminUrl = url.startsWith("/admin");
    const same = list.filter((c) => { try { return new URL(c.url).pathname.startsWith("/admin") === adminUrl; } catch (_) { return false; } });
    for (const c of same) { if ("focus" in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
