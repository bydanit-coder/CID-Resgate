const CACHE_NAME = "cid-resgate-f6-01";
const CORE = ["./index.html","./api.js","./experiencia.css","./cid.css","./tema.js","./icons/cid.svg","./icons/icon-512.png","./registo.js","./instrucao.css","./instrucao.js","./painel.js","./datas.js","./prontidao.js","./historico.js","./utils.js","./state.js","./backup.js","./ui.js","./app.js","./manifest.json"];
const paths = new Set(CORE.map(p => new URL(p, self.location).href));

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(CORE)));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k !== CACHE_NAME && (k.startsWith("cid-resgate-") || k === "t1-app-v14"))
    .map(k => caches.delete(k)))));
});
self.addEventListener("fetch", e => {
  const request = e.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Nunca guardar pedidos de dados, credenciais, links de acesso ou configuração.
  if (url.origin !== self.location.origin || url.search) return;
  if (url.pathname.endsWith("/supabase-config.js")) {
    e.respondWith(fetch(request, {cache:"no-store"}));
    return;
  }
  if (!paths.has(url.href) && request.mode !== "navigate") return;
  e.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(request.mode === "navigate" ? "./index.html" : request)) || Response.error();
  }));
});
