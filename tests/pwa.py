"""Cache, arranque sem rede e passagem de versão em Chromium com dois separadores locais."""
import os
import json
import shutil
import tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        # Alojamento com endereços canónicos, como em produção.
        if self.path == "/index.html":
            self.send_response(307)
            self.send_header("Location", "/")
            self.end_headers()
            return
        # Os dois sw.js de ensaio podem ser escritos no mesmo segundo.
        # O servidor local usa Last-Modified sem frações e pode responder 304 por engano.
        if self.path == "/sw.js":
            del self.headers["If-Modified-Since"]
        super().do_GET()


def preparar(pasta):
    # Servir só os recursos públicos de ensaio. A configuração real nunca é copiada.
    for padrao in ["*.js", "*.css", "manifest.json", "index.html"]:
        for f in root.glob(padrao):
            if f.name != "supabase-config.js":
                shutil.copyfile(f, pasta / f.name)
    shutil.copytree(root / "icons", pasta / "icons")
    (pasta / "supabase-config.js").write_text(
        "window.SB_URL='https://aaaaaaaaaaaaaaaaaaaa.supabase.co';"
        "window.SB_KEY='sb_publishable_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';"
    )


def recuperar_instalacao(ctx, url, pasta):
    """Reproduzir a entrada antiga em cache e atualizar sem fechar uma janela já aberta."""
    sw = pasta / "sw.js"
    corrigido = sw.read_text()
    sw.write_text("""
        self.addEventListener("install", e=>e.waitUntil(
          caches.open("cid-resgate-antiga").then(c=>c.add("./index.html"))));
        self.addEventListener("fetch", e=>{
          if (e.request.mode==="navigate" && !new URL(e.request.url).search)
            e.respondWith(caches.match("./index.html"));
        });
    """)
    p = ctx.new_page()
    try:
        p.goto(url + "/")
        p.evaluate("async()=> (await navigator.serviceWorker.ready).active.state")
        assert p.evaluate("async()=> (await caches.match('/index.html')).redirected")
        res = p.goto(url + "/?atualizar=1")
        assert res.status == 200 and not res.from_service_worker
        p.wait_for_selector("#myStatus .reg-tele")
        p.click("#myStatus .reg-tele")
        p.wait_for_selector("#posModal:visible")
        # Terminar o registo da página anterior antes de substituir o ficheiro.
        # reg.active pode ainda apontar para a instalação antiga ao concluir update().
        p.evaluate("""async()=>{
            const reg=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});
            window.instalacaoAntiga=reg.active;
        }""")
        sw.write_text(corrigido)
        p.evaluate("""async()=>{
            const reg=await navigator.serviceWorker.getRegistration();
            await reg.update();
            const novo=reg.installing || reg.waiting || reg.active;
            if (novo===window.instalacaoAntiga) throw Error("O servidor devolveu a versão anterior");
            await new Promise((ok,fail)=>{
              const verificar=()=>{
                if (novo.state==="activated") ok();
                if (novo.state==="redundant") fail(Error("Instalação interrompida"));
              };
              novo.addEventListener("statechange",verificar);
              verificar();
              setTimeout(()=>fail(Error("A correção ficou em espera")),8000);
            });
        }""")
        assert p.is_visible("#posModal") and p.evaluate("escritas===0")
        assert p.evaluate("async()=> !(await caches.has('cid-resgate-antiga'))")
        assert p.evaluate("async()=> (await caches.match('/')).redirected===false")
        assert p.evaluate("async()=> !(await caches.match('/index.html'))")
    finally:
        sw.write_text(corrigido)
        p.close()
    print("Recuperação da cache redirecionada sem perder o formulário OK")


def ensaio(url, pasta):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"))
        ctx = browser.new_context(color_scheme="dark", viewport={"width":390, "height":844})
        ctx.set_default_timeout(10000)
        ligar = True

        def pedidos(route):
            if not ligar:
                return route.abort()
            if route.request.url.startswith(url + "/"):
                return route.continue_()
            if route.request.url.startswith("https://cdn.jsdelivr.net/"):
                return route.fulfill(path=str(root / "tests" / "supabase-ficticio.js"),
                                     content_type="text/javascript", headers={"Access-Control-Allow-Origin":"*"})
            route.abort()

        ctx.route("**/*", pedidos)
        manifesto = json.loads((pasta / "manifest.json").read_text())
        assert manifesto["start_url"] == "./" and manifesto["id"] == "./index.html"
        recuperar_instalacao(ctx,url,pasta)
        p = ctx.new_page()
        res = p.goto(url + "/index.html")
        assert res.status == 200 and res.from_service_worker and res.request.redirected_from is None
        p.wait_for_function("!!navigator.serviceWorker.controller")
        p.wait_for_selector("#myStatus .reg-tele")
        p.click("#themeBtn")
        p.click("#myStatus .reg-tele")
        p.wait_for_selector("#posModal:visible")
        v1 = p.evaluate("async () => (await caches.keys())[0]")
        recursos = p.evaluate("""async nome => (await (await caches.open(nome)).keys())
                     .map(req=>new URL(req.url).pathname.split('/').pop())""", v1)
        assert {"cid.css","arranque.js","tema.js","cid.svg","resiliencia.js","manobras.css","manobras.js","catalogo.js","cursos.js","cursos.css",""} <= set(recursos)
        assert "brasao-192-v1.webp" in recursos
        assert "icon-512.png" not in recursos and "emblema.png" not in recursos
        assert "index.html" not in recursos
        assert "supabase-config.js" not in recursos
        q = ctx.new_page()
        res = q.goto(url + "/")
        assert res.status == 200 and res.from_service_worker and res.request.redirected_from is None
        q.wait_for_selector("#myStatus .reg-tele")
        q.goto(url + "/?r=chefe_cordas")
        q.click('[data-x="mv"]')
        q.click('#mvNova')
        q.fill('#mvNew','Treino em preparação')
        p.bring_to_front()

        # Uma publicação de ensaio enquanto a posição está por confirmar.
        v2 = v1 + "-teste"
        sw = pasta / "sw.js"
        sw.write_text(sw.read_text().replace(v1, v2))
        html = pasta / "index.html"
        html.write_text(html.read_text().replace("<body>",'<body data-nova="sim">'))
        p.evaluate("async () => (await navigator.serviceWorker.getRegistration()).update()")
        p.wait_for_selector("#novaVersao:visible")
        assert p.is_visible("#posModal") and p.evaluate("escritas===0")
        assert p.evaluate("async()=>!!(await navigator.serviceWorker.getRegistration()).waiting")
        assert p.evaluate("async()=>!(await (await fetch('./index.html')).text()).includes('data-nova')")
        p.close()
        assert q.evaluate("async()=>!!(await navigator.serviceWorker.getRegistration()).waiting")
        assert q.is_visible('#mvEditor') and q.input_value('#mvNew')=='Treino em preparação'
        assert q.evaluate("escritas===0")
        q.close()

        p = ctx.new_page()
        p.goto(url + "/")
        p.wait_for_function("async()=> (await caches.keys()).length===1 && (await caches.keys())[0].endsWith('-teste')")
        p.reload()
        assert p.get_attribute("body","data-nova") == "sim"
        p.wait_for_selector("#myStatus .reg-tele")
        assert not p.is_visible("#novaVersao")
        print("Atualização diferida, dois separadores e cache da nova versão OK")

        ligar = False
        ctx.set_offline(True)
        p.reload()
        p.wait_for_selector("#falhaArranque:visible")
        assert p.is_disabled("#lf button")
        assert p.evaluate("document.documentElement.dataset.theme==='light'")
        p.click("#auth [data-tema]")
        assert p.evaluate("document.documentElement.dataset.theme==='dark' && document.querySelector('#auth .cid-wordmark').naturalWidth>0 && document.querySelector('#auth .brasao').naturalWidth===192")
        ligar = True
        ctx.set_offline(False)
        p.click("#falhaArranque button")
        p.wait_for_selector("#myStatus .reg-tele")
        assert not p.is_visible("#falhaArranque")
        assert p.evaluate("escritas===0")
        print("Arranque sem rede e recuperação sem gravações OK")
        browser.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as nome:
        pasta = Path(nome)
        preparar(pasta)
        with ThreadingHTTPServer(("127.0.0.1",0),partial(Site,directory=nome)) as srv:
            Thread(target=srv.serve_forever,daemon=True).start()
            try:
                ensaio("http://127.0.0.1:" + str(srv.server_port), pasta)
            finally:
                srv.shutdown()
