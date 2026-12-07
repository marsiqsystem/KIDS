/*
 * The smart board's alerts (7 Dec 2026).
 *
 * Chrome on Android shows a notification only through a service worker, and
 * a notification is the one thing a web page can put on top of another app.
 * So when a hand goes up or a student writes while the teacher is in their
 * whiteboard app, the board page asks this worker to show it. Tapping it
 * brings the board page back, where "Let speak" is.
 *
 * It caches nothing and handles no requests: the board page must always be
 * live, never an old copy.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const board = list.find((c) => new URL(c.url).pathname.startsWith("/board"));
      if (board) return board.focus();
      return self.clients.openWindow("/board");
    }),
  );
});
