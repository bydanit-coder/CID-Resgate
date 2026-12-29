const CACHE_NAME = "cid-resgate-20261229-01";
const CORE = ["./index.html","./api.js","./arranque.js","./resiliencia.js","./experiencia.css","./cid.css","./tema.js","./icons/cid.svg","./icons/icon-512.png","./registo.js","./instrucao.css","./instrucao.js","./painel.js","./datas.js","./prontidao.js","./historico.js","./utils.js","./state.js","./backup.js","./ui.js","./app.js","./manifest.json"];
const paths = new Set(CORE.map(p => new URL(p, self.location).href));

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(CORE.map(path=>new Request(path,{cache:"reload"})))));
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
  // Não misturar o HTML de uma versão com módulos de uma versão em espera.
  const raiz = new URL("./",self.location).href;
  const chave = request.mode==="navigate" && url.href===raiz ? new URL("./index.html",raiz).href : url.href;
  if (!paths.has(chave)) return;
  e.respondWith(caches.open(CACHE_NAME).then(async cache=>
    (await cache.match(chave)) || fetch(request)
  ));
});
