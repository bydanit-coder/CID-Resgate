// Executa mesmo que o serviço de autenticação ou o módulo externo não carregue.
(() => {
  const aviso=document.getElementById("falhaArranque");
  const atualizar=document.getElementById("novaVersao");
  const formulario=document.getElementById("lf");
  const entrada=formulario.querySelector("button");
  let pronto=false, ultima=0, registo;
  function informar() {
    if (pronto) return;
    aviso.classList.remove("hide");
    aviso.querySelector("span").textContent=navigator.onLine
      ? "O arranque está a demorar. Verifica a ligação e volta a tentar."
      : "Sem ligação. Para entrar, liga-te à rede e volta a tentar.";
  }
  const relogio=setTimeout(informar,12000);
  entrada.disabled=true;
  formulario.addEventListener("submit", e=>{ if (!pronto) e.preventDefault(); });
  aviso.querySelector("button").onclick=()=>location.reload();
  window.addEventListener("offline",informar);
  window.addEventListener("online",()=>{ if (!pronto) informar(); });
  window.addEventListener("load",informar,{once:true});
  if (!navigator.onLine) informar();
  document.addEventListener("cid:pronto",()=>{
    pronto=true;
    clearTimeout(relogio);
    aviso.classList.add("hide");
    entrada.disabled=false;
  },{once:true});

  // O navegador ativa a nova versão depois de fechar todas as janelas desta app.
  // Nunca substituir o código de uma sessão em curso nem interromper formulários.
  if (!("serviceWorker" in navigator)) return;
  const observar = () => {
    if (registo.waiting && navigator.serviceWorker.controller) atualizar.classList.remove("hide");
    const nova=registo.installing;
    if (nova) nova.addEventListener("statechange",()=>{
      if (nova.state==="installed" && navigator.serviceWorker.controller) atualizar.classList.remove("hide");
    });
  };
  navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(r=>{
    registo=r;
    ultima=Date.now();
    observar();
    r.addEventListener("updatefound",observar);
  }).catch(()=>{ /* A aplicação continua disponível com rede. */ });
  const procurar=()=>{
    if (!registo || !navigator.onLine || document.hidden || Date.now()-ultima<3600000) return;
    ultima=Date.now();
    registo.update().catch(()=>{ ultima=0; });
  };
  document.addEventListener("visibilitychange",procurar);
  window.addEventListener("online",procurar);
})();
