const CACHE_NAME = "cid-resgate-20270102-backup-v1";
const CORE = ["./","./api.js","./arranque.js","./resiliencia.js","./experiencia.css","./cid.css","./gestao.css","./operacao.css","./manobras.css","./manobras.js","./catalogo.js","./efetivo.js","./efetivo-ui.js","./efetivo.css","./cursos.js","./cursos.css","./relatorios.css","./relatorios.js","./balanco.js","./emissao.js","./balanco.css","./auditoria.js","./tema.js","./icons/cid.svg","./icons/brasao-192-v1.webp","./icons/resgate.svg","./icons/resgate-180.png","./icons/resgate-192.png","./icons/resgate-512.png","./icons/resgate-maskable-512.png","./registo.js","./instrucao.css","./instrucao.js","./painel.js","./datas.js","./prontidao.js","./historico.js","./utils.js","./state.js","./backup.js","./cofre.js","./backup-guiado.js","./ui.js","./app.js","./manifest.json"];
const raiz = new URL("./",self.location).href;
const entradaAntiga = new URL("./index.html",raiz).href;
const daApp = k => k.startsWith("cid-resgate-") || k==="t1-app-v14";
const paths = new Set(CORE.map(p => new URL(p, self.location).href));

async function instalar() {
  // A Cloudflare redireciona index.html para a raiz. Uma resposta que já seguiu
  // um redirecionamento é inválida para uma navegação em modo manual no Safari.
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(CORE.map(path=>new Request(path,{cache:"reload",redirect:"error"})));
  if (!self.registration.active) return;
  // Só antecipar a ativação quando a versão anterior bloqueia a abertura.
  // Não recarregar janelas nem interromper formulários em curso.
  for (const nome of await caches.keys()) {
    if (nome===CACHE_NAME || !daApp(nome)) continue;
    const antiga = await caches.open(nome);
    if ((await antiga.match(entradaAntiga))?.redirected || (await antiga.match(raiz))?.redirected) {
      await self.skipWaiting();
      return;
    }
  }
}
self.addEventListener("install", e => e.waitUntil(instalar()));
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k !== CACHE_NAME && daApp(k))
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
  const chave = url.href===entradaAntiga ? raiz : url.href;
  if (!paths.has(chave)) return;
  e.respondWith(caches.open(CACHE_NAME).then(async cache=>{
    const resposta=await cache.match(chave);
    if (resposta && !resposta.redirected) return resposta;
    if (chave===raiz) return fetch(raiz,{cache:"no-store",redirect:"error"});
    return fetch(request);
  }));
});
