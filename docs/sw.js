const cacheName='hanngu-web-v19';
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(['./','index.html','style.css','app.js','library.js','files.json','video-library.js','video.js','speech.js','lessons.json','hanzi/index.json','vendor/hanzi-writer.min.js','curriculum.json','vocabulary.json','exercise_index.json','vendor/pdf.min.js','vendor/pdf.worker.min.js','vendor/pinyin-pro.js','landscape.svg','icon.svg','icon-192.png','icon-512.png','manifest.webmanifest']))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('hanngu-web-')&&k!==cacheName).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;e.respondWith(fetch(e.request).then(async r=>{
 if(r.ok&&new URL(e.request.url).pathname.includes('/hanzi/')){
  try{await (await caches.open(cacheName)).put(e.request,r.clone())}catch(_){}
 }
 return r
}).catch(()=>caches.match(e.request)))});
