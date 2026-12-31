import { db, fetchAllPages, loadLatestAll, loadPeople, loadTurnos } from "./api.js";
import { state, invalidateMoves, invalidateAllRegs, invalidateMyRegs } from "./state.js";
import { isCordas, panelVisible, openPasswordConfirm, repetir, toast, M } from "./ui.js";
import { ligado } from "./resiliencia.js";
import { escape as esc, formatDate, withTimeout, isSpecialMove } from "./utils.js";
import { hoje, mesesCompletos } from "./datas.js";
import { percentagem } from "./prontidao.js";
import { nomePosicao } from "./instrucao.js";
import { catalogo, porPosicao, validarNome } from "./manobras.js";

const $=id=>document.getElementById(id);
const compacto=()=>matchMedia("(max-width: 859px)").matches;
const desenhos={
  mais:"M12 5v14M5 12h14",
  cordas:"M5 10 10 4a5.4 5.4 0 0 1 8.5 6.7l-6 8a5.4 5.4 0 0 1-8.6-6.5L5 10Zm9 6 3.5-4.8m-5.3 4 3.4-4.7 2.8 2-3.5 4.7z",
  tele:"M2 7 22 2M12 5v4M7 9h10l3 6v3l-2 2H6l-2-2v-3l3-6ZM4 15h16M12 9v6",
  arquivo:"M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  lupa:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6",
  ordem:"M3 6h11M3 12h8M3 18h5M18 5v14m-4-4 4 4 4-4",
  pessoas:"M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M17 5a4 4 0 0 1 0 7M22 20v-1a5 5 0 0 0-3-4.6",
  editar:"m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4",
  fechar:"M6 6l12 12M6 18 18 6",
  seta:"m9 6 6 6-6 6", voltar:"M20 12H4m7-7-7 7 7 7", baixo:"m6 9 6 6 6-6",
  cadeado:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  repor:"M3 5v6h6M3 11a9 9 0 1 1 2 7"
};
const ic=n=>`<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${desenhos[n]}"/></svg>`;
const inicial=()=>({turno:"",busca:"",ordem:"nome",id:null,pos:1,aberta:false,arquivo:false,y:0,todos:false});
let vista=inicial(), dados, escolhido, pedido=0, pendente=false;
export function limparCatalogo() {
  pedido++;
  $("mv").inert=false;
  $("mv").removeAttribute("aria-busy");
  $("mvEditor")?.close();
  vista=inicial();
  dados=escolhido=null;
  pendente=false;
}
export const ocupadoCatalogo=()=>pendente || $("mvEditor")?.open || document.activeElement===$("mvBusca");
const valido=usuario=>usuario && usuario===state.user && panelVisible("mv") && isCordas();
const lerManobras=async()=>{
  const {data,error}=await fetchAllPages((lo,hi)=>db.from("manobras")
    .select("id,nome,ativo,especial",{count:"exact"}).order("nome").order("id").range(lo,hi));
  if (error || !data) throw error || Error("Leitura incompleta.");
  return data;
};

function cabecalho() {
  const {lista,turnos,estado}=dados;
  const n=lista.filter(m=>m.ativo).length;
  return `<header class="mc-topo">
    <h2>Manobras <span>${n} ${n===1?"ativa":"ativas"}</span></h2>
    <button class="primary" type="button" id="mvNova" aria-label="Nova manobra">${ic("mais")}Nova<span>manobra</span></button>
  </header>
  <div class="mc-ferramentas">
    <label class="mc-campo mc-pesquisa">${ic("lupa")}<input type="search" aria-label="Pesquisar manobra" id="mvBusca" autocomplete="off" placeholder="Pesquisar manobra" value="${esc(vista.busca)}"></label>
    <label class="mc-campo mc-turno">${ic("pessoas")}
      <select id="mvTurno" aria-label="Efetivo em análise" ${!estado?"disabled":""}>
        <option value="">Companhia</option>
        ${turnos.map(t=>`<option value="${esc(t.id)}">${esc(/^T[1-4]$/.test(t.nome)?"Turno "+t.id:t.nome)}</option>`).join("")}
      </select><span class="mc-compacta" aria-hidden="true"></span>${ic("baixo")}
    </label>
    <label class="mc-campo mc-ordem">${ic("ordem")}
      <select id="mvOrdem" aria-label="Ordenar manobras" ${!estado?"disabled":""}>
        <option value="nome">Nome A–Z</option><option value="prontidao">Menor prontidão</option><option value="antigas">Treino mais antigo</option>
      </select><span class="mc-compacta" aria-hidden="true"></span>${ic("baixo")}
    </label>
    <button id="mvLupa" class="secondary" type="button" aria-label="Pesquisar manobra" aria-expanded="false" aria-controls="mvBusca">${ic("lupa")}</button>
  </div>
  ${!estado?repetir("mv","Indicadores indisponíveis. Podes gerir as manobras."):""}
  <div class="mc-corpo">
    <div id="mvLista"></div>
    <aside id="mvFicha" aria-labelledby="mvTitulo"></aside>
  </div>
  <dialog id="mvEditor" aria-labelledby="mvEdTitulo">
    <form id="mvForm">
      <div class="mc-topo"><h3 id="mvEdTitulo"></h3><button type="button" id="mvFechar" aria-label="Fechar">${ic("fechar")}</button></div>
      <label for="mvNew">Nome da manobra</label>
      <input id="mvNew" name="nome" autocomplete="off" aria-describedby="mvNota mvm">
      <p id="mvNota"></p>
      <div id="mvm" class="msg" role="alert"></div>
      <button type="button" class="secondary hide" id="mvOutra">Abrir ficha existente</button>
      <div class="mc-acoes"><button type="button" id="mvCancelar" class="secondary">Cancelar</button>
      <button type="submit" class="primary" id="mvAdd"></button></div>
    </form>
  </dialog>`;
}

const dataPratica=item=>item.data ? formatDate(item.data) : item.linhas.length?"Sem registo":"Sem elegíveis";
const areaNome={cordas:"Resgate com cordas",tele:"Teleférico",arquivo:"Desativadas"};
function linha(item) {
  const {m,valor,cor,tele}=item;
  return `<button type="button" class="mc-linha" data-mv="${esc(m.id)}" aria-controls="mvFicha"
      ${m.id===vista.id?'aria-current="true"':""}>
    <span class="mc-nome">${esc(m.nome)}${tele?ic("cadeado"):""}
      <small>${!m.ativo?"Desativada":item.indisponivel?"Dados indisponíveis":(item.data?"Último treino · ":"")+dataPratica(item)}</small>
    </span>
    ${m.ativo?`<span class="mc-indice" data-cor="${cor||"none"}">
      <span class="mc-barra" aria-hidden="true"><i style="width:${Math.round(valor||0)}%"></i></span>
      <b aria-label="Prontidão ${percentagem(valor)}">${percentagem(valor)}</b></span>`:""}
    ${ic("seta")}
  </button>`;
}
function grupo(chave,lista) {
  if (!lista.length) return "";
  const titulo=`<span class="mc-grupo-titulo">${ic(chave)}${areaNome[chave]}<b>${lista.length}</b></span>`;
  const html=lista.map(linha).join("");
  if (chave==="arquivo") return `<details id="mvArquivo" class="surface mc-grupo" ${vista.arquivo||vista.busca?"open":""}>
    <summary>${titulo}${ic("baixo")}</summary>${html}</details>`;
  return `<section class="surface mc-grupo">
    <h3>${titulo}<small>Prontidão</small></h3>${html}</section>`;
}

function pessoal(item) {
  const {linhas,tele}=item;
  const pessoas=tele?porPosicao(item,vista.pos):linhas;
  const falta=pessoas.filter(x=>!x.data).length;
  const posicoes=tele?`<div class="mc-posicoes" role="group" aria-label="Escolher posição do teleférico">
    ${[1,2,3,4].map(n=>`<button type="button" data-mv-pos="${n}" aria-pressed="${n===vista.pos}">
      <strong>${nomePosicao(n)}</strong><small>${linhas.filter(x=>x.pos[n-1].data).length}/${linhas.length}</small></button>`).join("")}
    </div>`:"";
  return `<section class="mc-equipa">
    ${tele?`<h4>Com registo por posição</h4>${posicoes}`:""}
    <h4>${tele?"Posição "+nomePosicao(vista.pos):"Operacionais"}<span>${falta} sem registo</span></h4>
    <ul>${pessoas.slice(0,vista.todos?undefined:5).map(x=>{
      const meses=x.data?mesesCompletos(x.data,dados.ref):null;
      const idade=meses===null?"Sem registo":meses===0?"< 1 mês":meses===1?"1 mês":meses+" meses";
      return `<li data-cor="${x.data?x.cor:"none"}"><strong>${esc(x.p.numero_operacional||"—")}</strong><span>T${esc(x.p.turno_id)}</span>
        <time ${x.data?`datetime="${x.data}"`:""}>${formatDate(x.data)}</time>
        <small>${esc(idade)}</small></li>`;
    }).join("")}</ul>
    ${pessoas.length>5?`<button id="mvTodos" type="button" aria-expanded="${vista.todos}">${vista.todos?"Mostrar menos":"Ver os "+pessoas.length+" operacionais"} ${ic("baixo")}</button>`:""}
  </section>`;
}

function ficha(item) {
  if (!item) return "";
  const {m,tele,linhas,com,valor,cor}=item;
  const ambito=vista.turno ? "Turno "+vista.turno : "Companhia";
  const detalhe=!m.ativo ? "<p>Esta manobra mantém o histórico. Reativa-a para voltar a registar treinos.</p>" :
    item.indisponivel?"<p>Não foi possível calcular os indicadores.</p>" :
    !linhas.length ? `<p>Sem operacionais elegíveis no efetivo selecionado.${tele?" Confirma a participação no dispositivo.":""}</p>` :
    `<div class="mc-resumo" data-cor="${cor}">
      <div class="mc-anel">
        <svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="42"/><circle cx="48" cy="48" r="42" pathLength="100" stroke-dasharray="${valor} 100" transform="rotate(-90 48 48)"/></svg>
        <strong>${percentagem(valor)}</strong>
      </div>
      <div><h4>Prontidão · ${esc(ambito)}</h4><b>${com} de ${linhas.length} com registo</b>
      <small>${item.data?"Último treino · "+formatDate(item.data):"Sem treinos registados"}</small></div>
    </div>`;
  return `<button type="button" id="mvVoltar">${ic("voltar")} Manobras</button>
    <div class="surface mc-detalhe">
      <div class="mc-estado">
        <span>${ic(tele?"tele":"cordas")} ${areaNome[tele?"tele":"cordas"]}</span>
        <b>${tele?ic("cadeado")+" Protegida":m.ativo?"Ativa":"Desativada"}</b>
      </div>
      <h3 id="mvTitulo" tabindex="-1">${esc(m.nome)}</h3>
      ${detalhe}
      ${tele ? '<p class="mc-nota">A posição 1 vale metade da prontidão. As posições 2, T e VE dividem a outra metade.</p>' : `
      <div class="mc-acoes"><button type="button" class="secondary mv-rename">${ic("editar")}Renomear</button>
        <button type="button" class="secondary ${m.ativo?"mv-disable":"mv-enable"}">${ic(m.ativo?"arquivo":"repor")}${m.ativo?"Desativar":"Reativar"}</button></div>`}
      ${linhas.length?pessoal(item):""}
    </div>`;
}

function desenhar() {
  const {lista,pessoas,estado,ref}=dados;
  const grupos=catalogo(lista,pessoas,estado,vista,ref);
  const items=Object.values(grupos).flat();
  escolhido=items.find(x=>x.m.id===vista.id)||items[0];
  if (vista.id!==escolhido?.m.id) {
    vista.id=escolhido?.m.id;
    vista.todos=false;
    vista.pos=1;
  }
  if (!escolhido) vista.aberta=false;
  if (escolhido && !escolhido.m.ativo) vista.arquivo=true;
  const semResultados=vista.busca?`<div class="surface mc-vazio" role="status">Nenhuma manobra encontrada.
    <button class="secondary" type="button" id="mvLimpar">Limpar pesquisa</button></div>`:
    '<div class="surface mc-vazio">Ainda não há manobras. Usa «Nova» para começar.</div>';
  $("mvLista").innerHTML=items.length?Object.entries(grupos).map(([k,a])=>grupo(k,a)).join(""):semResultados;
  if ($("mvArquivo")) $("mvArquivo").ontoggle=e=>{if(e.target.isConnected) vista.arquivo=e.target.open;};
  $("mvFicha").innerHTML=ficha(escolhido);
  $("mv").classList.toggle("mc-aberta",vista.aberta);
  $("mv").classList.toggle("mc-sem",!escolhido);
}
function focoNoItem() {
  const alvo=$("mvLista").querySelector('[aria-current="true"]');
  if (alvo) {
    alvo.focus({preventScroll:true});
    const r=alvo.getBoundingClientRect();
    if (r.top<85 || r.bottom>innerHeight-(compacto()?75:0)) alvo.scrollIntoView({block:"center"});
  }
}
function abrir(id) {
  vista.y=window.scrollY;
  Object.assign(vista,{id,pos:1,aberta:true,todos:false});
  desenhar();
  $("mvFicha").scrollTop=0;
  if (compacto()) {
    window.scrollTo({top:0,behavior:"instant"});
    $("mvTitulo")?.focus({preventScroll:true});
  } else focoNoItem();
}
function voltar() {
  vista.aberta=false;
  $("mv").classList.remove("mc-aberta");
  window.scrollTo({top:vista.y,behavior:"instant"});
  focoNoItem();
}
function editor(m=null) {
  const modal=$("mvEditor");
  modal.alvo=m;
  $("mvNew").value=m?.nome||"";
  $("mvEdTitulo").textContent=m?"Renomear manobra":"Nova manobra";
  $("mvAdd").textContent=m?"Guardar":"Criar manobra";
  $("mvNota").textContent=m?"Os registos existentes mantêm-se.":"A nova manobra fica ativa em Resgate com cordas.";
  $("mvOutra").classList.add("hide");
  M("mvm","");
  modal.showModal();
  $("mvNew").focus();
  $("mvNew").select();
}
function erroNome({erro,outra}) {
  M("mvm",erro);
  $("mvOutra").classList.toggle("hide",!outra);
  if (outra) $("mvOutra").onclick=()=>{
    $("mvEditor").close();
    vista.busca=$("mvBusca").value="";
    abrir(outra.id);
  };
  $("mvNew").focus();
}

async function guardar(acao,m) {
  const usuario=state.user;
  if (pendente || !valido(usuario) || (m && isSpecialMove(m))) return;
  const criar=acao==="Criar", renomear=acao==="Renomear", ativo=acao==="Reativar";
  const edita=criar||renomear, modal=$("mvEditor");
  const voltarFoco=document.activeElement;
  let nome;
  if (edita) {
    const validacao=validarNome($("mvNew").value,dados.lista,m);
    if (validacao.erro) return erroNome(validacao);
    nome=validacao.nome;
    modal.close();
  }
  const descricao=criar?`Criar «${nome}» em Resgate com cordas?`:
    renomear?`Alterar «${m.nome}» para «${nome}»? O histórico mantém-se.`:
    `${acao} «${m.nome}» para toda a Companhia? ${ativo?"Volta a permitir novos registos.":"Sai do registo e do planeamento. O histórico mantém-se."}`;
  pendente=true;
  const painel=$("mv");
  try {
    const ok=await openPasswordConfirm(acao+" manobra",descricao,acao);
    if (!valido(usuario) || !modal.isConnected) return;
    if (!ok) {
      if (edita) modal.showModal();
      voltarFoco?.focus();
      return;
    }
    painel.inert=true;
    painel.setAttribute("aria-busy","true");
    if (!ligado()) throw Error();
    // Conferir o catálogo no servidor antes de escrever. Nunca repetir uma gravação automaticamente.
    const lista=await lerManobras();
    if (!valido(usuario) || !modal.isConnected) return;
    const atual=m && lista.find(x=>x.id===m.id);
    if (m && (!atual || atual.nome!==m.nome || atual.ativo!==m.ativo || isSpecialMove(atual))) {
      toast("A manobra mudou. Confere a ficha atualizada antes de continuar.","err",5000);
      return await renderCordasManobras(true);
    }
    if (edita) {
      const validacao=validarNome(nome,lista,m);
      if (validacao.erro) {
        dados.lista=lista;
        painel.inert=false;
        desenhar();
        modal.showModal();
        return erroNome(validacao);
      }
    }
    const q=criar?db.from("manobras").insert({nome}):
      db.from("manobras").update(renomear?{nome}:{ativo})
        .eq("id",m.id).eq("nome",m.nome).eq("ativo",m.ativo).eq("especial",false);
    const resposta=await withTimeout(Promise.resolve(q.select("id").single()));
    if (state.user!==usuario) return;
    invalidateMoves(); invalidateAllRegs(); invalidateMyRegs();
    if (!resposta.data?.id || resposta.error) throw Error();
    const texto=criar?"Manobra criada.":renomear?"Nome atualizado.":ativo?"Manobra reativada.":"Manobra desativada. Histórico preservado.";
    toast(texto,"ok");
    if (!valido(usuario)) return;
    if (edita) vista.busca="";
    Object.assign(vista,{id:resposta.data.id,aberta:true,arquivo:!edita&&!ativo,todos:false});
    if (await renderCordasManobras(true) && valido(usuario)) {
      painel.inert=false;
      if (compacto()) $("mvTitulo")?.focus();
      else focoNoItem();
    }
  } catch {
    if (!valido(usuario)) return;
    invalidateMoves(); invalidateAllRegs();
    toast("Operação por confirmar. Confere a lista antes de repetir.","err",6000);
    await renderCordasManobras(true);
  } finally {
    if (state.user===usuario) {
      painel.inert=false;
      painel.removeAttribute("aria-busy");
      pendente=false;
    }
  }
}

function ligar() {
  const box=$("mv"), editorNome=$("mvEditor");
  const pesquisa=mostrar=>{
    box.classList.toggle("mc-procurar",mostrar);
    $("mvLupa").setAttribute("aria-expanded",String(mostrar));
    $("mvLupa").setAttribute("aria-label",mostrar?"Fechar pesquisa":"Pesquisar manobra");
    $("mvLupa").innerHTML=ic(mostrar?"fechar":"lupa");
  };
  pesquisa(!!vista.busca);
  $("mvLupa").onclick=()=>{
    const mostrar=!box.classList.contains("mc-procurar");
    pesquisa(mostrar);
    if (mostrar) $("mvBusca").focus();
    else { vista.busca=$("mvBusca").value=""; desenhar(); }
  };
  $("mvBusca").oninput=e=>{vista.busca=e.target.value;desenhar();};
  $("mvTurno").value=vista.turno;
  $("mvOrdem").value=vista.ordem;
  const legendas=()=>{
    $("mvTurno").nextElementSibling.textContent=vista.turno?"Turno "+vista.turno:"Companhia";
    $("mvOrdem").nextElementSibling.textContent={nome:"Nome A–Z",prontidao:"Prontidão ↑",antigas:"Mais antigo"}[vista.ordem];
  };
  legendas();
  $("mvTurno").onchange=e=>{vista.turno=e.target.value;vista.todos=false;legendas();desenhar();};
  $("mvOrdem").onchange=e=>{vista.ordem=e.target.value;vista.id=null;legendas();desenhar();};
  $("mvNova").onclick=()=>editor();
  $("mvFechar").onclick=$("mvCancelar").onclick=()=>editorNome.close();
  $("mvNew").oninput=()=>{M("mvm","");$("mvOutra").classList.add("hide");};
  $("mvForm").onsubmit=e=>{
    e.preventDefault();
    guardar(editorNome.alvo?"Renomear":"Criar",editorNome.alvo);
  };
  $("mvLista").onclick=e=>{
    if (e.target.closest("#mvLimpar")) {
      vista.busca=$("mvBusca").value="";
      $("mvBusca").focus();
      desenhar();
    }
    const linha=e.target.closest("[data-mv]");
    if (linha) abrir(dados.lista.find(x=>String(x.id)===linha.dataset.mv)?.id);
  };
  $("mvFicha").onclick=e=>{
    const b=e.target.closest("button");
    if (!b || !escolhido) return;
    if (b.id==="mvVoltar") return voltar();
    if (b.matches(".mv-rename")) return editor(escolhido.m);
    if (b.matches(".mv-enable,.mv-disable")) return guardar(escolhido.m.ativo?"Desativar":"Reativar",escolhido.m);
    if (b.dataset.mvPos || b.id==="mvTodos") {
      if (b.dataset.mvPos) vista.pos=Number(b.dataset.mvPos);
      else vista.todos=!vista.todos;
      $("mvFicha").querySelector(".mc-equipa").outerHTML=pessoal(escolhido);
      const alvo=b.id?$(b.id):box.querySelector('[data-mv-pos][aria-pressed="true"]');
      alvo.focus({preventScroll:true});
      if (b.id && !vista.todos) alvo.scrollIntoView({block:"nearest"});
    }
  };
}

export async function renderCordasManobras(forcar=false,guarda=null) {
  const usuario=state.user, box=$("mv");
  if (!valido(usuario) || (!forcar && (pendente || $("mvEditor")?.open))) return false;
  const token=++pedido;
  if (!dados) box.innerHTML='<p class="mc-vazio" role="status">A carregar manobras…</p>';
  try {
    const [lista,analise]=await Promise.all([lerManobras(),
      Promise.all([loadPeople(),loadTurnos(),loadLatestAll()]).catch(()=>null)]);
    if (!valido(usuario) || pedido!==token) return false;
    if(guarda&&!guarda())return null;
    const [pessoas,turnos]=analise||[[],[]];
    const estado=analise?{latestAll:state.latestAll,telePosData:state.telePosData}:null;
    dados={lista,pessoas,turnos,estado,ref:hoje()};
    if (!turnos.some(t=>String(t.id)===vista.turno)) vista.turno="";
    box.innerHTML=cabecalho();
    ligar();
    desenhar();
    return !!estado;
  } catch {
    if(guarda&&!guarda())return null;
    if (valido(usuario) && token===pedido) {
      box.classList.remove("mc-aberta");
      box.innerHTML=repetir("mv","Não foi possível obter as manobras.");
    }
    return false;
  }
}
