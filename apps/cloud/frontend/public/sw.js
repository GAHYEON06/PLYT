// No accounts, chats, signed media or API responses in Cache Storage.
self.addEventListener('install', e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e=>{
 if(e.request.mode==='navigate') e.respondWith(fetch(e.request).catch(()=>new Response(
 '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="background:#18191e;color:white;font:18px system-ui;text-align:center;padding:24vh 12px"><h1 style="color:#fcfe81">PLYT</h1>인터넷 연결을 확인해 주세요.<p><a style="color:#fcfe81" href="/v1">다시 연결</a>',
 {headers:{'Content-Type':'text/html;charset=utf-8'}})))
})
