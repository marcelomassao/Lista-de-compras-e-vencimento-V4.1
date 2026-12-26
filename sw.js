// Mude a versão a cada publicação para limpar caches antigos.
const C='casa-em-dia-v6';const A=['./','index.html','styles.css','app.js','manifest.webmanifest','icon-192.png','icon-512.png','vendor/qrcode.min.js','vendor/jsQR.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
// Rede primeiro (sempre pega a versão nova do GitHub Pages); sem internet, usa o cache.
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{if(res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}return res})
  .catch(()=>caches.match(r,{ignoreSearch:true}).then(x=>x||caches.match('index.html'))))});
// Push real (servidor): payload JSON {title, body, tag}
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(_){d={title:'Casa em Dia',body:e.data?e.data.text():''}}
e.waitUntil(self.registration.showNotification(d.title||'Casa em Dia',{body:d.body,tag:d.tag,icon:'icon-192.png',badge:'icon-192.png'}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(l=>l.length?l[0].focus():clients.openWindow('./index.html')))});
self.addEventListener('periodicsync',e=>{if(e.tag==='casa-check')e.waitUntil(clients.matchAll().then(l=>l.forEach(c=>c.postMessage('check'))))});
