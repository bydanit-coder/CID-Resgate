// Carregar antes das folhas de estilo. Nenhum dado da sessão é usado pelo tema.
(() => {
  const chave = "cid-theme";
  const raiz = document.documentElement;
  const sistema = window.matchMedia("(prefers-color-scheme: dark)");
  const corBarra = document.querySelector('meta[name="theme-color"]');
  const preferencia = valor => ["light","dark"].includes(valor) ? valor : null;
  let escolha = null;
  try { escolha = preferencia(localStorage.getItem(chave)); } catch { /* Armazenamento privado. */ }

  function aplicar() {
    const tema = escolha || (sistema.matches ? "dark" : "light");
    const escuro = tema === "dark";
    raiz.dataset.theme = tema;
    corBarra.content = escuro ? "#0c1218" : "#0e2a47";
    for (const botao of document.querySelectorAll("[data-tema]")) {
      botao.title = escuro ? "Ativar modo claro" : "Ativar modo escuro";
      botao.setAttribute("aria-label",botao.title);
    }
    for (const botao of document.querySelectorAll("[data-automatico]")) {
      botao.disabled = escolha===null;
      botao.textContent = escolha ? "Usar tema do dispositivo" : "A seguir o tema do dispositivo";
    }
  }

  function escolher(valor) {
    escolha = valor;
    let guardado = true;
    try {
      if (valor) localStorage.setItem(chave,valor);
      else localStorage.removeItem(chave);
    } catch { guardado = false; }
    aplicar();
    const aviso = document.getElementById("announcer");
    if (aviso) aviso.textContent = (raiz.dataset.theme==="dark" ? "Modo escuro." : "Modo claro.") +
      (guardado ? "" : " A preferência só se mantém nesta sessão.");
  }

  aplicar();
  document.addEventListener("DOMContentLoaded", () => {
    aplicar();
    for (const botao of document.querySelectorAll("[data-tema]"))
      botao.addEventListener("click",()=>escolher(raiz.dataset.theme==="dark" ? "light" : "dark"));
    for (const botao of document.querySelectorAll("[data-automatico]"))
      botao.addEventListener("click",()=>escolher(null));
  },{once:true});
  if (sistema.addEventListener) sistema.addEventListener("change",aplicar);
  else sistema.addListener(aplicar);
  window.addEventListener("storage",e=>{
    if (e.key!==chave && e.key!==null) return;
    escolha=preferencia(e.newValue);
    aplicar();
  });
})();
