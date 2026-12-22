const prefix='smart-streamer-'
const version=prefix+'__VERSION__'
const shell=__PRECACHE__
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith(prefix)&&name!==version) await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||url.origin!==location.origin||!shell.includes(url.pathname)) return
  event.respondWith(caches.open(version).then(async c=>await c.match(url.pathname)||fetch(event.request)))
})
