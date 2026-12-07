const CACHE='ilmaya-shell-v6-20261208-1';
const FILES=[
  './',
  './index.html',
  './css/style.css?v=20261207-14',
  './js/firebase-config.js',
  './js/app.js?v=20261207-14',
  './manifest.webmanifest?v=20261208-1',
  './assets/pwa-192.png',
  './assets/pwa-512.png',
  './assets/pwa-512-maskable.png',
  './assets/ilmaya-favicon.png'
];
self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(keys=>Promise.all(
    keys.filter(key=>key.startsWith('ilmaya-shell-')&&key!==CACHE).map(key=>caches.delete(key))
  )).then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  const isAppAsset=/\/(js\/app\.js|js\/firebase-config\.js|css\/style\.css)$/.test(url.pathname);
  if(isAppAsset){
    event.respondWith(fetch(event.request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
      return response;
    }).catch(()=>caches.match(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
    return response;
  }).catch(()=>caches.match('./index.html'))));
});