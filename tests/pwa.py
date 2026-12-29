"""Cache, arranque sem rede e passagem de versão em Chromium com dois separadores locais."""
import os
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
        p = ctx.new_page()
        p.goto(url + "/index.html")
        p.wait_for_function("async () => (await navigator.serviceWorker.getRegistration())?.active?.state==='activated'")
        # Simular uma abertura posterior à instalação completa, sem tomar o controlo
        # da janela que iniciou a instalação.
        p.evaluate("async () => (await navigator.serviceWorker.ready).active.state")
        p.close()
        p = ctx.new_page()
        p.goto(url + "/index.html")
        p.wait_for_function("!!navigator.serviceWorker.controller")
        p.wait_for_selector("#myStatus .reg-tele")
        p.click("#themeBtn")
        p.click("#myStatus .reg-tele")
        p.wait_for_selector("#posModal:visible")
        v1 = p.evaluate("async () => (await caches.keys())[0]")
        recursos = p.evaluate("""async nome => (await (await caches.open(nome)).keys())
                     .map(req=>new URL(req.url).pathname.split('/').pop())""", v1)
        assert {"cid.css","arranque.js","tema.js","cid.svg","resiliencia.js","index.html"} <= set(recursos)
        assert "supabase-config.js" not in recursos
        q = ctx.new_page()
        q.goto(url + "/")
        q.wait_for_selector("#myStatus .reg-tele")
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
        assert p.evaluate("document.documentElement.dataset.theme==='dark' && document.querySelector('#auth .cid-wordmark').naturalWidth>0")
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
