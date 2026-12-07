"use strict";

// Change the cache version when the page, catalog, or artwork changes.
const cachePrefix = "appdeck-ios-";
const cacheName = `${cachePrefix}v4`;
const files = [
  "./", "./site.css", "./app.js", "./manifest.webmanifest",
  "./icons/appdeck-180.png", "./icons/appdeck-192.png", "./icons/appdeck-512.png"
].map(file => new URL(file, self.registration.scope).href);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map(file => new Request(file, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const oldCaches = (await caches.keys()).filter(name => name.startsWith(cachePrefix) && name !== cacheName);
    await Promise.all(oldCaches.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";

  if (request.method !== "GET" || !files.includes(url.href)) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) return response;
      const cached = await caches.match(url.href, { cacheName });
      return cached || response;
    } catch (error) {
      const cached = await caches.match(url.href, { cacheName });
      if (cached) return cached;
      throw error;
    }
  })());
});
