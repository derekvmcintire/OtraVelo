/* global self, build, caches, URL, Request, fetch */
const scope = new URL(self.registration.scope);
const shellUrl = new URL('index.html', scope).href;
const assets = new Set(build.files.map(path => new URL(path, scope).href));
const cachePrefix = 'otravelo-shell:' + scope.href + ':';
const cacheName = cachePrefix + build.version;

async function populateShell() {
  const files = await Promise.all([...assets].map(async url => {
    const request = new Request(url, { cache: 'reload' });
    const response = await fetch(request);
    const isHtml = response.headers.get('content-type')?.includes('text/html');
    if (!response.ok || (url === shellUrl ? !isHtml : isHtml)) {
      throw new Error('Could not cache ' + new URL(url).pathname);
    }
    return [request, response];
  }));
  const cache = await caches.open(cacheName);
  try {
    await Promise.all(files.map(([request, response]) => cache.put(request, response)));
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

self.addEventListener('install', event => {
  event.waitUntil(populateShell());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const oldVersions = (await caches.keys()).filter(name => name.startsWith(cachePrefix) && name !== cacheName);
    await Promise.all(oldVersions.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const entryNavigation = request.mode === 'navigate' && url.origin === scope.origin &&
    (url.pathname === scope.pathname || url.pathname === new URL(shellUrl).pathname);
  const key = entryNavigation ? shellUrl : url.href;
  if (!entryNavigation && !assets.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(key)) ?? fetch(request);
  })());
});
