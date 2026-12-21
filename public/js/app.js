// Cleanup stub if a browser loads a stale cached index.html referencing legacy js/app.js.
(function () {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (regs) {
      return Promise.all(regs.map(function (r) { return r.unregister(); }));
    }).then(function () {
      if (typeof caches !== 'undefined') {
        return caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        });
      }
    }).finally(function () {
      if (!sessionStorage.getItem('ilmaya_sw_cleared')) {
        sessionStorage.setItem('ilmaya_sw_cleared', '1');
        location.reload();
      }
    });
  }
})();
