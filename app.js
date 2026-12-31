import {limparEfetivo,irRevalidacoes,lerCursos} from "./efetivo-ui.js";
import {emCordas,porDefinir,membroCID} from "./prontidao.js";
import {companhias,origem as companhiaAtual} from "./efetivo.js";
/**
 * @module app
 * Orquestração principal: boot, handlers, atalhos, pull-to-refresh
 */
import { renderCordasManobras, limparCatalogo, ocupadoCatalogo } from "./catalogo.js";
import { ligado } from "./resiliencia.js";
import { contagem, situacaoHoje, prepararLote, resumoLote } from "./registo.js";
import { nomePosicao } from "./instrucao.js";
import { diaSeguinte, inicioLisboa } from "./datas.js";
import { state, tokens, flags, invalidateMoves, invalidatePeople, invalidateAllRegs, invalidateMyRegs } from "./state.js";
import { db, loadMoves, loadPeople, loadTurnos, loadSpecialAssignments, loadLatestAll, insertRecords, registos, loadProfile, convite, gerirAcesso, signupCordas, sendFirstAccessLink } from "./api.js";
import {
  M, setBtnBusy, toast, applyLegend,
  isChief, isCordas, isChefeTurno, panelVisible, applicableMovesForUser, manterFoco, updateModalOverflow, repetir, syncBatch, selecaoLote,
  renderMine, renderTeam, abrirManobra, initManage, refreshManage, renderUsers, mostrarGestao, syncSelectionUI,
  syncCustomDate,
  openPasswordConfirm, closePasswordConfirm, verifyPasswordAndConfirm,
  openSimpleModal, closeSimpleModal, closeModals,
  loadFind, resetFind, updateOnlineStatus, rerenderMinePage,
  renderAuditReport, exportAuditCSV,
  openConfirm, bindConfirmModal, confirmarRotina,
  renderOverview, renderCordasTurnos, renderOperacionalFicha,
  editarDatasAudit, resetAuditFilters, invalidaRelatorio, limparRelatorios, renderCordasAuditoria, buildCommandReport, printReport,
  exportCordasAuditCSV, applyAuditFilters, auditPager, exportBackupJSON, nomeFromEmail, setAuditMode, openCursoHist,
} from "./ui.js";
import {
  localDateKey, isSpecialMove, escape, vibrate, formatDate, FIND_PAGE
} from "./utils.js";

const $ = (id) => document.getElementById(id);

const semRede = "Sem ligação. Nada foi enviado. Volta a confirmar quando tiveres rede.";
function aviso(id, texto) {
  const box=$(id);
  const span=box.querySelector("span");
  if(span.textContent!==(texto||""))span.textContent=texto||"";
  box.classList.toggle("hide",!texto);
}
function mostrarDuvidas() {
  const n=registos.pendentes();
  aviso("avisoRegistos",n ? contagem(n)+" por confirmar. Verifica antes de repetir. A verificação não envia registos." : "");
}
async function gravar(linhas) {
  const utilizador=state.user;
  const espera=setTimeout(()=>{
    if (state.user===utilizador) toast("A aguardar confirmação. Evita repetir o registo.","info",5000);
  },2000);
  try {
    const r=await insertRecords(linhas);
    if (state.user===utilizador) mostrarDuvidas();
    return r;
  } finally { clearTimeout(espera); }
}

const bindInfoPopovers = () => {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".info-btn");
    if (btn) {
      const pop = btn.nextElementSibling;
      const wasHidden = pop.classList.contains("hide");
      document.querySelectorAll(".info-pop").forEach(p => p.classList.add("hide"));
      document.querySelectorAll(".info-btn").forEach(b => b.setAttribute("aria-expanded", "false"));
      if (wasHidden) { pop.classList.remove("hide"); btn.setAttribute("aria-expanded", "true"); }
      return;
    }
    if (!e.target.closest(".info-wrap")) {
      document.querySelectorAll(".info-pop:not(.hide)").forEach(p => p.classList.add("hide"));
      document.querySelectorAll(".info-btn").forEach(b => b.setAttribute("aria-expanded", "false"));
    }
  });
};

const bindLogin = () => {
  $("lf").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector(".primary");
    if (btn.disabled) return;
    if (!ligado()) return M("am","Liga-te à rede para entrar.");
    setBtnBusy(btn, true, "A entrar…");
    try {
      const { error } = await db.auth.signInWithPassword({ email:$("e").value.trim(), password:$("p").value });
      if (error) return M("am","Não foi possível entrar. Verifica os dados de acesso e a ligação.");
      await start();
    } catch {
      M("am","Não foi possível confirmar a sessão. Verifica a ligação e tenta novamente.");
    } finally { setBtnBusy(btn,false); }
  };
};

let starting;
const start = () => {
  if (!starting) starting = startSession().finally(() => { starting = null; });
  return starting;
};
const startSession = async () => {
  if (state.user) return true;
  try {
    const { data: { user } } = await db.auth.getUser();
    if (!user) { M("am", "Não foi possível iniciar a sessão."); return false; }
    if (isRecoveryUrl() || pendingPw() === String(user.id)) {
      setPendingPw(user.id);
      showFirstAccess();
      return false;
    }
    const pending = await convite("estado");
    if (pending.receber) {
      let accepted = pending.aceite;
      if (!accepted && await openConfirm({title:"Convite de chefia",message:"Aceitas assumir a chefia das Cordas? O titular terá de concluir a transferência.",confirmLabel:"Aceitar"})) {
        await convite("aceitar");
        accepted = true;
      }
      await db.auth.signOut({scope:"local"});
      M("am", accepted ? "Aceitação registada. Volta a entrar quando o titular concluir a transferência." : "Convite pendente. Podes voltar a entrar para aceitar.");
      return false;
    }
    const profile = await loadProfile(user);
    if (!profile || !profile.ativo || profile.role === "externo") {
      await db.auth.signOut({scope:"local"});
      throw new Error("Perfil sem acesso. Contacta o Chefe das Cordas.");
    }

    state.user = user;
    state.profile = { ...profile };
    const cordas = isCordas();
    const identificacao = cordas
      ? (nomeFromEmail(state.profile.email) || state.profile.nome || "Chefe das Cordas")
      : (state.profile.nome || state.profile.numero_operacional || "—");
    const who = $("who");
    $("whoNum").textContent = cordas ? identificacao.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join("").toUpperCase() :
      String(state.profile.numero_operacional || identificacao);
    who.setAttribute("aria-label",identificacao+(cordas ? " · Transferir chefia" : ""));
    who.disabled = !cordas;
    $("tabs").classList.toggle("comando",cordas);
    who.title = who.getAttribute("aria-label");
    who.onclick = cordas ? openTransferModal : null;
    $("role").textContent = cordas
      ? "Chefe das Cordas"
      : (isChefeTurno() ? "Chefe de turno" : state.profile.gestor ? "Gestor" : "Operacional");
    const tid = state.profile.turno_id;
    $("turnoBadge").textContent = cordas || !tid ? "Resgate" : "T" + tid;
    document.querySelectorAll(".cordas-tab").forEach(b => b.classList.toggle("hide", !cordas));
    document.querySelector('[data-x="reg"]').classList.toggle("hide", cordas);
    document.querySelector('[data-x="team"]').classList.toggle("hide", cordas);
    $("mt").classList.toggle("hide", !(isChefeTurno() || !!state.profile?.gestor));
    $("tabs").classList.toggle("admin", isChief() || !!state.profile?.gestor);
    $("auth").classList.add("hide"); $("app").classList.remove("hide");
    document.querySelectorAll(".tab,.panel").forEach(x => x.classList.remove("on"));
    const defaultTab = cordas ? "ov" : "reg";
    document.querySelector(`[data-x="${defaultTab}"]`).classList.add("on");
    $(defaultTab).classList.add("on");
    marcarSeparador();
    M("rm", ""); M("gm", ""); M("am", "");
    closeModals();
    // A equipa já inclui as atribuições de Teleférico.
    await Promise.all([loadMoves(),loadPeople()]);
    if (state.user !== user) return false;
    if (cordas) await showOverview(); else await renderMine();
    ultimaRetoma=Date.now();
    $("p").value = "";
    return true;
  } catch (err) {
    resetAuth();
    M("am", err?.message || "Não foi possível iniciar a sessão.");
    return false;
  }
};

const resetAuth = () => {
  limparCatalogo();limparEfetivo();
  state.user = null; state.profile = null; state.moves = []; state.people = [];
  state.latestAll = new Map(); state.latestMine = new Map(); state.myRows = []; state.myPage = 1;
  state.pesquisaFicha=""; state.origemTele=false;
  registoPendente=null;
  registos.limpar();
  ultimaRetoma=0;
  cancelarRetomaAdiada();
  mostrarDuvidas();
  aviso("avisoDados","");
  $("myStatus").removeAttribute("aria-busy");
  $("teamReadiness").replaceChildren();
  $("ringPct").textContent="—";
  $("meuRingPct").textContent="—";
  $("areasEquipa").replaceChildren();
  $("areasMinhas").replaceChildren();
  $("teamSelection").textContent="";
  $("clearTeamFilter").classList.add("hide");
  $("cf").inert=false;
  $("cf").reset();
  syncCustomDate();
  setBtnBusy($("batchSubmit"),false);
  $("filtroEquipa").open=false;
  $("historicoMeu").open=false;
  $("mineArea").value="";
  $("totalHoje").removeAttribute("aria-label");
  for (const d of $("manage").querySelectorAll("details")) d.open=!!d.closest("#cf");
  mostrarGestao("cf");
  $("ordemEfetivo").value="numero";
  $("findUser").replaceChildren();
  $("findMove").replaceChildren();
  $("findDate").value="";
  $("loteResumo").replaceChildren();
  $("indicesEfetivo").replaceChildren();
  M("rm",""); M("gm","");
  $("batchPreview").textContent="";
  state.selected.clear(); state.selectedTeamUsers.clear(); state.find = { rows: [], total: 0, page: 1, status: "idle" };
  state.promises = {}; state.movesDirty = true; state.peopleDirty = true; state.allDirty = true;
  state.allLoaded = false; state.myDirty = true; state.myLoaded = false;
  state.telePosData.clear();
  clearTimeout(flags.findTimer);
  for (const key of Object.keys(tokens)) tokens[key]++;
  limparRelatorios();
  for (const id of ["ov","mv","tu","au","teams","planoMeu","planoEquipa","mine","myStatus","teamUserFilter","users","batchUsers","batchMoves","all","auditReport","printArea"]) $(id)?.replaceChildren();
  closePasswordConfirm(false);
  state.specialMove = null; state.specialAssignments.clear(); state.overviewTurno = null; state.overviewTele = false;
  state.pendingMoves = new Map();
  state.fichaUser = null;
  $("app").classList.add("hide"); $("auth").classList.remove("hide");
  $("login").classList.remove("hide"); $("firstAccess").classList.add("hide");
  $("am").className = "msg"; $("tabs").classList.remove("admin"); $("mt").classList.add("hide");
  $("lf").reset(); closeModals();
  $("turnoBadge").textContent="";
  $("whoNum").textContent="";
  $("who").removeAttribute("aria-label");
  $("who").removeAttribute("title");
  $("who").onclick = null;
  $("who").disabled = true;
  $("role").textContent="";
  marcarSeparador();
};

const marcarSeparador = () => {
  for (const btn of $("tabs").querySelectorAll(".tab")) {
    btn.setAttribute("aria-controls",btn.dataset.x);
    if (btn.classList.contains("on")) btn.setAttribute("aria-current","page");
    else btn.removeAttribute("aria-current");
  }
};

const mostrarTurnos = async (uid=null,guarda=null) => {
  try {
    let resultado;
    if (uid==null) resultado=await renderCordasTurnos(guarda);
    else {
      resultado=await renderOperacionalFicha(uid,guarda);
      if (state.origemTele && $("fichaBack")) $("fichaBack").textContent="← Teleférico";
    }
    if(resultado===null)return null;
  } catch {
    if(guarda&&!guarda())return null;
    $("tu").innerHTML = repetir("tu","Não foi possível carregar "+(uid==null?"os turnos.":"a ficha."));
    return false;
  }
  return true;
};

const showOverview = async (guarda=null) => {
  try { return (await renderOverview(guarda))===null?null:true; }
  catch {
    if(guarda&&!guarda())return null;
    $("ov").innerHTML = repetir("ov","Dados de prontidão indisponíveis.");
    return false;
  }
};
const switchTab = (name,ficha=null) => {
  if (!state.user || !["reg","team","manage","ov","mv","tu","au"].includes(name)) return;
  if (document.querySelector('[data-x="' + name + '"]')?.classList.contains("hide")) return;
  invalidatePeople(); invalidateAllRegs();
  closeModals();
  state.origemTele = name==="tu" && ficha!=null;
  if (name !== "ov") { state.overviewTurno = null; state.overviewTele = false; }
  document.querySelectorAll(".tab,.panel").forEach(x => x.classList.remove("on"));
  const tab = document.querySelector(`[data-x="${name}"]`);
  if (tab) tab.classList.add("on");
  const panel = $(name); if (panel) panel.classList.add("on");
  marcarSeparador();
  if (window.scrollY > 0) window.scrollTo({top:0,behavior:"instant"});
  if (name === "reg") { invalidateMyRegs(); M("rm",""); renderMine(); }
  if (name === "team") renderTeam();
  if (name === "manage") { mostrarGestao("cf"); initManage(); }
  if (name === "ov") showOverview();
  if (name === "mv") renderCordasManobras();
  if (name === "tu") mostrarTurnos(ficha);
  if (name === "au") renderCordasAuditoria();
};

let registoPendente = null;
const registarHoje = async btn => {
  const sessao = state.user;
  if (!sessao || registoPendente || btn.disabled || !panelVisible("reg")) return;
  if (!ligado()) { M("rm",semRede); $("rm").focus(); return; }
  const m = applicableMovesForUser(state.profile.id).find(x=>String(x.id)===btn.dataset.manobra);
  if (!m) return M("rm","A manobra já não está disponível. Atualiza a lista.");
  const dia = localDateKey();
  const atual = situacaoHoje(m,state.myRows,dia);
  if (atual.feito) return;
  registoPendente = sessao;
  M("rm","");
  let posicaoLista = null;
  const saida = (texto,tipo) => {
    M("rm",texto,tipo);
    if (!panelVisible("reg")) return;
    if (tipo!=="ok") { $("rm").focus(); return; }
    // Manter a lista no ponto de trabalho depois de confirmar, mesmo no fim do Teleférico.
    const linha=[...$("myStatus").querySelectorAll("[data-manobra]")].find(b=>b.dataset.manobra===btn.dataset.manobra);
    if (linha && posicaoLista!=null && window.scrollY>0) {
      window.scrollBy({top:linha.getBoundingClientRect().top-posicaoLista,behavior:"instant"});
    }
    if ($("rm").getBoundingClientRect().top < 70) toast(texto,"ok");
    if (linha && (document.activeElement===document.body || document.activeElement===btn)) {
      const alvo=linha.disabled ? linha.closest(".area-manobras").querySelector("h3") : linha;
      alvo.focus({preventScroll:true});
    }
  };
  try {
    let posicao = null;
    if (isSpecialMove(m)) {
      posicao = await openPosModal(`${formatDate(dia)} · Escolhe a posição para registar a manobra.`,atual.posicoes);
      if (!posicao || atual.posicoes.includes(posicao)) return;
    } else {
      const ok = await openConfirm({title:"Registar manobra",message:m.nome+"\nHoje · "+formatDate(dia),confirmLabel:"Registar hoje"});
      if (!ok) return;
    }
    if (sessao!==state.user || !panelVisible("reg")) return;
    if (dia!==localDateKey()) {
      await renderMine(true);
      return saida("O dia mudou. Escolhe novamente a manobra.");
    }
    if (!ligado()) return saida(semRede);
    if (!btn.isConnected) return saida("A lista foi atualizada. Confirma a manobra novamente.");
    $("myStatus").setAttribute("aria-busy","true");
    btn.disabled = true;
    btn.querySelector(".reg-acao").textContent = "A registar…";
    const result = await gravar([{user_id:state.profile.id,manobra_id:m.id,realizado_em:dia,posicao}]);
    if (sessao!==state.user) return;
    const nome = m.nome+(posicao ? " · "+nomePosicao(posicao) : "");
    invalidateMyRegs(); invalidateAllRegs();
    if (ligado()) {
      if (panelVisible("reg")) {
        if (btn.isConnected) posicaoLista=btn.getBoundingClientRect().top;
        await renderMine(true,true);
      } else if (panelVisible("team")) await renderTeam();
    } else if (btn.isConnected) {
      btn.disabled=!result.naoEnviado;
      btn.querySelector(".reg-acao").textContent=result.naoEnviado ? "Registar" : result.error ? "Por confirmar" : "Registada";
    }
    if (sessao!==state.user) return;
    if (result.error) {
      const texto=result.error.message;
      if (panelVisible("reg")) saida(texto); else toast(texto,"err");
      return;
    }
    const texto = nome+" · "+(result.verificado ? "Registo confirmado no histórico" : result.inserted ? "Registo guardado" : "Já registada")+" em "+formatDate(dia)+".";
    if (panelVisible("reg")) saida(texto,"ok"); else toast(texto,"ok");
    if (result.inserted) vibrate(30);
  } catch {
    if (sessao===state.user) {
      await renderMine(true);
      saida("Não foi possível confirmar o registo. Consulta o histórico antes de repetir.");
    }
  } finally {
    if (registoPendente===sessao) {
      registoPendente=null;
      $("myStatus").removeAttribute("aria-busy");
      if (btn.isConnected && !btn.disabled) btn.focus({preventScroll:true});
    }
  }
};

const bindForms = () => {
  $("mineArea").onchange = () => { state.myPage=1; rerenderMinePage(); };
  $("totalHoje").onclick = () => {
    const detalhe = $("historicoMeu");
    if (state.myPage!==1 || $("mineArea").value) { $("mineArea").value=""; state.myPage=1; rerenderMinePage(); }
    detalhe.open=true;
    const titulo=detalhe.querySelector("summary");
    titulo.focus({preventScroll:true});
    titulo.scrollIntoView({block:"start"});
  };
  $("myStatus").onclick = e=>{
    const btn=e.target.closest("[data-manobra]");
    if (btn) registarHoje(btn);
  };
  for (const btn of $("manage").querySelectorAll("[data-gestao]")) {
    btn.onclick = () => mostrarGestao(btn.dataset.gestao);
  }
  $("ordemEfetivo").onchange = renderUsers;
  $("gruposEfetivo").onclick=ev=>{
    const filtro=ev.target.closest("[data-listar]");
    if(!filtro)return;
    const box=$("gruposEfetivo");
    box.dataset.grupo=box.dataset.grupo===filtro.dataset.listar?"todos":filtro.dataset.listar;
    renderUsers();
    box.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  };
  const alterarLote = () => {
    if (!$("gm").querySelector("[data-repetir-painel]")) M("gm","");
    syncBatch();
  };
  $("loteUsers").onclick = () => {
    const todos = !$("batchUsers").querySelector("input:checked");
    for (const caixa of $("batchUsers").querySelectorAll("input")) caixa.checked=todos;
    $("batchUsers").closest("details").open=true;
    alterarLote();
  };
  $("loteMoves").onclick = () => {
    for (const caixa of $("batchMoves").querySelectorAll("input")) caixa.checked=false;
    alterarLote();
  };
  $("cf").addEventListener("change", (e) => {
    if (e.target.id==="customDateToggle") {
      syncCustomDate();
      if (e.target.checked) $("customDate").focus();
    }
    alterarLote();
  });
  $("cf").onsubmit = async e => {
    e.preventDefault();
    const sessao = state.user;
    const btn = $("batchSubmit");
    if (!sessao || btn.disabled || btn.classList.contains("busy")) return;
    if (!ligado()) { M("gm",semRede); $("gm").focus(); return; }
    const {pessoas,manobras} = selecaoLote();
    const hoje = !$("customDateToggle").checked;
    const dia = hoje ? localDateKey() : $("customDate").value;
    if (!dia || dia>localDateKey()) return M("gm","Escolhe uma data até hoje.");
    M("gm","");
    setBtnBusy(btn,true,"A verificar…");
    $("cf").inert=true;
    let enviado = false;
    try {
      await Promise.all([loadSpecialAssignments(true),loadMoves(true)]);
      if (sessao!==state.user || !panelVisible("manage")) return;
      const lote = prepararLote(state.people,state.moves,pessoas,manobras);
      if (lote.alterado || !lote.pares.length) return M("gm","A seleção já não é válida. Atualiza a Gestão e revê as escolhas.");
      for (const par of lote.pares) {
        if (!isSpecialMove(par.m)) continue;
        par.posicao = await openPosModal(`N.º ${par.p.numero_operacional} · ${formatDate(dia)}. Escolhe a posição para incluir na revisão.`);
        if (!par.posicao || sessao!==state.user) return;
      }
      const ok = await openConfirm({title:"Rever registos", message:resumoLote(lote,dia),confirmLabel:"Registar"});
      if (!ok || sessao!==state.user || !panelVisible("manage")) return;
      if (hoje && dia!==localDateKey()) return M("gm","O dia mudou. Revê a data e confirma de novo.");
      btn.textContent="A registar…";
      enviado=true;
      const rows = lote.pares.map(({p,m,posicao})=>({user_id:p.id,manobra_id:m.id,realizado_em:dia,posicao:posicao || null}));
      const result = await gravar(rows);
      if (sessao!==state.user) return;
      invalidateAllRegs(); invalidateMyRegs();
      if (result.error) return M("gm",result.error.message);
      const {inserted,ignored} = result;
      const texto = result.verificado ? formatDate(dia)+" · Todos os registos do lote foram confirmados no histórico." :
        formatDate(dia)+" · "+contagem(inserted)+(inserted===1?" guardado.":" guardados.")+
        (ignored ? ` ${ignored} duplicado${ignored===1?" ignorado.":"s ignorados."}` : "");
      e.target.reset();
      syncCustomDate();
      if (panelVisible("manage")) {
        const atualizado = await refreshManage();
        if (atualizado && sessao===state.user) M("gm",texto,"ok");
        else if (sessao===state.user) toast(texto,"ok");
      } else {
        toast(texto,"ok");
        if (panelVisible("team")) await renderTeam();
        if (panelVisible("reg")) await renderMine();
      }
    } catch {
      if (sessao===state.user) M("gm",enviado ? "Confirma a gravação em «Localizar registo» antes de repetir." : "A verificação falhou. Não foram enviados registos. Tenta novamente.");
    } finally {
      if (sessao===state.user) {
        $("cf").inert=false;
        setBtnBusy(btn,false);
        syncBatch();
        if (panelVisible("manage") && $("gm").textContent) $("gm").focus();
      }
    }
  };

};

const bindDelegated = () => {
  $("out").onclick = async () => { await db.auth.signOut(); resetAuth(); M("am", "Sessão terminada.", "ok"); };
  $("manualBtn").onclick = () => openSimpleModal(isCordas() ? "manualCordasModal" : isChefeTurno() ? "manualChefeModal" : "manualOperacionalModal");
  document.querySelectorAll("[data-x]").forEach(b => { b.onclick = () => switchTab(b.dataset.x); });

  const aoEditar=(e)=>{
    const id=e.target.id;
    if (["rpMode","rpMonth","rpYear","rpTurno"].includes(id)) {
      invalidaRelatorio();
      const anual=$("rpMode").value==="anual";
      $("rpMesLabel").classList.toggle("hide",anual);
      $("rpAnoLabel").classList.toggle("hide",!anual);
    } else if (["auFrom","auTo"].includes(id)) editarDatasAudit();
    else if (["auNum","auPor","auTurno","auMove","auTipo"].includes(id)) auditPager(0);
  };
  $("au").addEventListener("input",e=>{ if(e.target.tagName!=="SELECT") aoEditar(e); });
  $("au").addEventListener("change",e=>{
    if(e.target.tagName==="SELECT") aoEditar(e);
  });
  const irPara=id=>{
    $(id).focus({preventScroll:true});
    $(id).scrollIntoView({block:"start"});
  };
  $("au").addEventListener("click", async e=>{
    const btn=e.target.closest("button");
    if (!btn||btn.disabled||!isCordas()) return;
    if (btn.dataset.raIr) return irPara(btn.dataset.raIr);
    if (btn.dataset.auditar) return setAuditMode(btn.dataset.auditar);
    if (btn.classList.contains("audit-del")) return handleAuditDelete(btn);
    if (btn.classList.contains("audit-reat")) return handleAuditReactivate(btn);
    if (btn.id==="auFilter") return applyAuditFilters();
    if (btn.id==="auLimpar") return resetAuditFilters();
    if (btn.id==="auPrev"||btn.id==="auNext") return auditPager(btn.id==="auPrev"?-1:1);
    if (btn.id==="auCsv") return exportCordasAuditCSV();
    if (btn.id==="rpPrint") return printReport();
    if (btn.id==="rpAudit") {
      const intervalo=$("rpOut").querySelector(".relatorio")?.dataset;
      if (!intervalo) return;
      $("auFrom").value=intervalo.inicio;
      $("auTo").value=intervalo.fim;
      resetAuditFilters();
      $("auTurno").value=$("rpTurno").value;
      irPara("auTitulo");
      if (await applyAuditFilters()) setAuditMode("manobras");
      return;
    }
    if (btn.id==="rpGen") {
      const out=$("rpOut"),inputs=[$("rpMode"),$("rpMonth"),$("rpYear"),$("rpTurno")];
      invalidaRelatorio();
      setBtnBusy(btn,true,"A gerar…");
      inputs.forEach(el=>el.disabled=true);
      try {
        invalidateMoves(); invalidatePeople(); invalidateAllRegs();
        const html=await buildCommandReport(...inputs.map(el=>el.value));
        if (html && out.isConnected && isCordas()) {
          out.innerHTML=html;
          $("rpAcoes").classList.remove("hide");
        }
      } catch (e) {
        out.textContent=e instanceof RangeError?e.message:"Relatório indisponível. Confirma a ligação e tenta novamente.";
      } finally {
        inputs.forEach(el=>el.disabled=false);
        setBtnBusy(btn,false);
      }
      return;
    }
    if (btn.id==="bkExport") {
      setBtnBusy(btn,true,"A exportar…");
      await exportBackupJSON();
      setBtnBusy(btn,false);
    }
  });

  $("tu").addEventListener("click", async (e) => {
  if (e.target.closest("#fichaMenuBtn")) { const m = $("fichaMenu"); if (m) m.classList.toggle("hide"); return; }
  const openMenu = $("fichaMenu");
  if (openMenu && !openMenu.classList.contains("hide") && !e.target.closest("#fichaMenu")) openMenu.classList.add("hide");
  if (e.target.closest("#fichaMenu")) setTimeout(() => { const m = $("fichaMenu"); if (m) m.classList.add("hide"); }, 0);
  const acao=e.target.closest("#opAdd,#ligarConta,#retirarConta");
  if (acao) {
    if (acao.disabled || !isCordas()) return;
    const sessao=state.user;
    setBtnBusy(acao,true,"A verificar…");
    try {
      if (acao.id==="opAdd") await handleAddOperacional();
      else await alterarAcesso(acao.id==="retirarConta");
    } catch {
      if (sessao===state.user) {
        invalidatePeople();
        toast("Operação por confirmar. Atualiza a ficha antes de repetir.","err",6000);
      }
    } finally { if (acao.isConnected) setBtnBusy(acao,false); }
    return;
  }
  const inativo = e.target.closest("[data-retomar-mat]");
  if (inativo) {
    const p=state.people.find(x=>!x.ativo && String(x.matricula)===inativo.dataset.retomarMat);
    if (!p) return;
    $("procurarFicha").value="";
    $("procurarFicha").oninput();
    $("opMat").closest("details").open=true;
    $("opMat").value=p.matricula;
    $("opMat").oninput();
    if(!$("opNome").value) $("opNome").value=nomeFromEmail(p.email)||"";
    $("opMat").focus();
    return;
  }
  const chip = e.target.closest(".ficha-btn");
  if (chip) {
    await mostrarTurnos(chip.dataset.u);
    $("fichaBack")?.focus();
    return;
  }
  if (e.target.closest("#fichaBack")) {
    const uid = state.fichaUser;
    if (state.origemTele) {
      state.overviewTele=true;
      switchTab("ov");
    } else {
      await mostrarTurnos();
      const lista=state.pesquisaFicha ? $("resultadosFicha") : $("listaTurnos");
      [...(lista?.querySelectorAll(".ficha-btn") || [])].find(x=>x.dataset.u===String(uid))?.focus();
    }
    return;
  }
  if (e.target.closest("#fichaTurno")) { openTurnoModal(); return; }
  const cb = e.target.closest(".curso-btn"); if (cb) { await openCursoHist(state.fichaUser, cb.dataset.c); return; }
  if (e.target.closest("#fichaOrigem")) { await handleTurnoOrigem(); return; }
  if (e.target.closest("#fichaCompanhia")) { await trocarCompanhia(); return; }
  if (e.target.closest("#fichaNum")) { await handleFichaRenumber(); return; }
  if (e.target.closest("#fichaLink")) { await handleReenviarLink(); return; }
  if (e.target.closest("#fichaChief")) { await handleTornarChefeTurno(); return; }
  const starF = e.target.closest(".user-star"); if (starF) { await handleToggleGestor(starF.dataset.u); return; }
  if (e.target.closest("#fichaDesat")) { await handleFichaDesativar(); return; }
});

  $("users").addEventListener("click", async e => {
    const escolha=e.target.closest("[data-decidir]");
    if(escolha) return decidirCordas(escolha);
    const gerir=e.target.closest(".g-gerir");
    if (gerir) {
      const caixa=$(gerir.getAttribute("aria-controls"));
      gerir.setAttribute("aria-expanded",String(!caixa.classList.toggle("hide")));
      return;
    }
    const ir = e.target.closest("[data-historico]");
    if (ir) {
      mostrarGestao("consulta");
      $("findUser").value=ir.dataset.historico;
      $("findMove").value="";
      $("findDate").value="";
      clearTimeout(flags.findTimer);
      loadFind(1,true);
      window.scrollTo({top:0,behavior:"instant"});
      $("findUser").focus({preventScroll:true});
      return;
    }
    const star = e.target.closest(".user-star");
    if (star) {
      const p=state.people.find(p=>String(p.id)===star.dataset.u);
      if (!p || !isChefeTurno()) return;
      const sessao=state.user, verbo=p.gestor ? "Retirar" : "Dar";
      const ok=await openPasswordConfirm(verbo+" acesso à Gestão","N.º "+p.numero_operacional+
        (p.gestor?" vai perder o acesso à Gestão do turno.":" vai poder gerir os registos do turno."),verbo+" acesso");
      if (ok && sessao===state.user && star.isConnected) await handleToggleGestor(star.dataset.u);
      return;
    }
    const del = e.target.closest(".del");
    if (del) await handleDeactivate(del);
  });
  $("teams").addEventListener("click", (e) => {
    const toggle = e.target.closest(".team-toggle");
    if (toggle) abrirManobra(toggle.closest(".team-card"),toggle.getAttribute("aria-expanded")!=="true");
  });

  // Ao abrir um painel lateral comprido, a coluna deixa de estar fixa.
  for (const aside of document.querySelectorAll(".op-painel")) {
    aside.addEventListener("toggle",e=>{
      if (!e.target.open || !matchMedia("(min-width:901px) and (min-height:680px)").matches) return;
      const titulo=e.target.querySelector("summary");
      if (titulo && titulo.getBoundingClientRect().top<78) titulo.scrollIntoView({block:"start"});
    },true);
  }
  for (const painel of [$("reg"),$("team")]) painel.addEventListener("click",e=>{
    const atalho=e.target.closest("[data-ir-area],[data-ir-manobra],[data-ir-resumo]");
    if (!atalho) return;
    const lista=painel.id==="reg" ? $("myStatus") : $("teams");
    let alvo;
    if (atalho.hasAttribute("data-ir-resumo")) {
      alvo=painel.querySelector("h2");
    } else if (atalho.dataset.irArea) {
      alvo=lista.querySelector(`[data-area="${atalho.dataset.irArea}"] h3`);
    } else {
      const id=atalho.dataset.irManobra;
      const linha=[...lista.querySelectorAll("[data-manobra],[data-equipa-id]")].find(el=>
        (el.dataset.manobra || el.dataset.equipaId)===id);
      if (!linha) return;
      if (painel.id==="team") abrirManobra(linha,true);
      alvo=linha.querySelector(".team-toggle") || linha;
    }
    if (!alvo) return;
    alvo.focus({preventScroll:true});
    alvo.scrollIntoView({block:atalho.dataset.irManobra ? "center" : "start"});
    alvo.classList.add("op-localizado");
    setTimeout(()=>alvo.classList.remove("op-localizado"),1700);
  });

  $("app").addEventListener("click", async e=>{
    const nome=e.target.closest("[data-repetir-painel]")?.dataset.repetirPainel;
    if (!nome || !panelVisible(nome) || !state.user) return;
    if (nome==="tu") await mostrarTurnos(state.fichaUser);
    else switchTab(nome);
  });
  $("clearTeamFilter").onclick = () => {
  $("filtroEquipa").querySelector("summary").focus({preventScroll:true});
  state.selectedTeamUsers.clear();
  document.querySelectorAll(".team-user-check").forEach(c => { c.checked = false; });
  renderTeam();
};

  $("teamUserFilter").addEventListener("change", (e) => {
    if (e.target.classList.contains("team-user-check")) {
      const uid = String(e.target.dataset.u);
      if (e.target.checked) state.selectedTeamUsers.add(uid);
      else state.selectedTeamUsers.delete(uid);
      renderTeam();
    }
  });

  $("all").addEventListener("change", (e) => {
    if (e.target.classList.contains("all-check")) {
      const id = String(e.target.value);
      if (e.target.checked) state.selected.add(id);
      else state.selected.delete(id);
      syncSelectionUI();
    }
  });

  $("ov").addEventListener("click", async (e) => {
    if (e.target.closest("#ovBack")) {
      const turno = state.overviewTurno;
      state.overviewTurno=null; state.overviewTele=false;
      await showOverview();
      const origem=turno==null ? $("ovTele") : $("ov").querySelector(`[data-t="${turno}"]`);
      origem?.focus();
      return;
    }
    if (e.target.closest("#ovTele")) { state.overviewTele = true; await showOverview(); $("ovBack")?.focus(); return; }
    if(e.target.closest("[data-ef-pendentes]")){irRevalidacoes();switchTab("tu");return;}
    const treg = e.target.closest(".tele-pos-reg");
    if (treg) { await handleTelePosReg(treg); return; }
    const tchip = e.target.closest(".tele-chip");
    if (tchip) { switchTab("tu",tchip.dataset.u); return; }
    const tog = e.target.closest(".team-toggle");
    if (tog) { abrirManobra(tog.closest(".team-card"),tog.getAttribute("aria-expanded")!=="true"); return; }
    const card = e.target.closest(".turno-card");
    if (card) { state.overviewTurno = Number(card.dataset.t); await showOverview(); $("ovBack")?.focus(); }
  });

  for (const id of ["findUser","findMove","findDate"]) {
    $(id).onchange = () => {
      // Cancelar logo a pesquisa anterior, incluindo as seleções de outras páginas.
      resetFind();
      flags.findTimer=setTimeout(()=>loadFind(1,true),180);
    };
  }
  $("limparConsulta").onclick=()=>{
    $("findUser").value=$("findMove").value=$("findDate").value="";
    resetFind();
    $("findUser").focus();
  };
  $("findToday").onclick=()=>{
    clearTimeout(flags.findTimer);
    $("findDate").value=localDateKey();
    loadFind(1,true);
  };
  $("all").onclick=e=>{
    if (e.target.closest("#repetirConsulta")) loadFind(state.find.page,false);
  };

  $("deleteSelected").onclick = async () => {
    const btn = $("deleteSelected");
    if (btn.disabled) return;
    const ids = [...state.selected];
    if (!ids.length) return;
    const ok = await openPasswordConfirm("Eliminar registos", `Eliminar ${contagem(ids.length)}? Esta ação é definitiva.`, "Eliminar");
    if (!ok) return;
    btn.disabled = true; btn.classList.add("busy");
    try {
      const numeric = ids.every(x => /^\d+$/.test(x));
      const finalIds = numeric ? ids.map(Number) : ids;
      const { error, count } = await db.from("registos").delete({ count: "exact" }).in("id", finalIds);
      if (error) throw error;
      if (count !== finalIds.length) {
        state.selected.clear();
        invalidateAllRegs(); invalidateMyRegs();
        await loadFind(1, false);
        throw new Error("Não foi possível confirmar todas as eliminações. Revê os registos restantes.");
      }
      M("gm", "Registos eliminados.", "ok");
      toast("Registos eliminados", "ok");
      state.selected.clear();
      invalidateAllRegs(); invalidateMyRegs();
      await loadLatestAll(true);
      if (panelVisible("manage")) await refreshManage();
      if (panelVisible("team")) renderTeam();
      if (panelVisible("reg")) renderMine();
    } catch (err) { M("gm", err.message); }
    finally { btn.disabled = false; btn.classList.remove("busy"); syncSelectionUI(); }
  };

  $("minePrev").onclick = () => {
    if (state.myPage > 1) { state.myPage--; rerenderMinePage(); $("mine").scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  $("mineNext").onclick = () => {
    if (!$("mineNext").disabled) { state.myPage++; rerenderMinePage(); $("mine").scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  const paginaRegistos = delta => {
    const pagina = state.find.page + delta;
    if (pagina<1 || pagina > Math.ceil(state.find.total/FIND_PAGE)) return;
    loadFind(pagina,false);
    $("findSummary").focus({preventScroll:true});
    $("findSummary").scrollIntoView({block:"start"});
  };
  $("allPrev").onclick = () => paginaRegistos(-1);
  $("allNext").onclick = () => paginaRegistos(1);
};

const EMAIL_CIDADE = /^[a-z0-9]+([.\-][a-z0-9]+)*@cm-lisboa\.pt$/i;
const transferValid = () =>
  $("trNome").value.trim().length > 1 &&
  EMAIL_CIDADE.test($("trEmail").value.trim());

const syncTransferBtn = () => $("trOk").classList.toggle("hide", !transferValid());

const handleReenviarLink = async () => {
  const p = personF(state.fichaUser);
  if (!p?.ativo || !p.auth_id || !p.email || p.role==="externo") return M("tum", "Sem conta de acesso ativa.");
  const ok = await openPasswordConfirm("Reenviar link",
    `Reenviar o link de primeiro acesso para ${p.email}?`, "Reenviar");
  if (!ok) return;
  const { error } = await sendFirstAccessLink(p.email);
  if (error) return M("tum", error.message);
  M("tum", `Link de acesso reenviado para ${p.email}.`, "ok");
  toast(`Link reenviado para ${p.email}.`, "ok", 5000);
};

const openTransferModal = async () => {
  if (!isCordas()) return;
  try {
    const current = await convite("estado");
    $("trNome").value = current.nome || "";
    $("trEmail").value = current.email || "";
    $("trNome").disabled = $("trEmail").disabled = !!current.email;
    $("trCancel").classList.toggle("hide", !current.email);
    $("trOk").textContent = current.email ? "Concluir transferência" : "Enviar convite";
    $("trOk").disabled = !!current.email && !current.aceite;
    M("trMsg", current.email ? (current.aceite ? "O sucessor aceitou. Podes concluir a transferência." : "A aguardar aceitação. Volta a abrir esta janela para atualizar.") : "Continuas em funções até o sucessor aceitar e confirmares a transferência. Convite válido por 24 horas.", "ok");
    syncTransferBtn();
    openSimpleModal("transferModal");
  } catch { toast("Não foi possível consultar a transferência.", "err"); }
};

const bindTransferModal = () => {
  ["trNome", "trEmail"].forEach(id => $(id).addEventListener("input", syncTransferBtn));
  $("trCancel").onclick = async () => {
    try { await convite("cancelar"); closeSimpleModal("transferModal"); toast("Convite cancelado.","ok"); }
    catch { M("trMsg","Não foi possível cancelar o convite."); }
  };
  $("trOk").onclick = async () => {
    const btn=$("trOk");
    if (btn.disabled || !transferValid()) return;
    const nome=$("trNome").value.trim(), email=$("trEmail").value.trim().toLowerCase();
    const concluir=$("trEmail").disabled;
    closeSimpleModal("transferModal");
    if (!await openPasswordConfirm("Transferir chefia", concluir
      ? "Confirmas a passagem da chefia a " + nome + " (" + email + ")? A tua conta ficará desativada."
      : "Enviar convite de chefia a " + nome + " (" + email + ")?", concluir ? "Concluir" : "Convidar")) return;
    btn.disabled = true;
    try {
      if (concluir) {
        await convite("concluir", email);
        await db.auth.signOut({scope:"local"});
        resetAuth(); M("am","Chefia transferida.","ok");
        return;
      }
      const res = await signupCordas({email});
      if (res.error) throw res.error;
      await convite("preparar",email,nome);
      const {error} = await sendFirstAccessLink(email);
      if (error) {
        await convite("cancelar");
        throw new Error("Envio falhou. Convite cancelado. A chefia mantém-se.");
      }
      toast("Convite enviado. Continuas em funções até à confirmação final.","ok",6000);
    } catch(e) { toast(e.message || "Não foi possível confirmar a operação. Consulta o estado do convite.","err",7000); }
    finally { btn.disabled = false; }
  };
};

const bindDetailsTransitions = () => {
  const animate = (details, shouldOpen) => {
    const content = details.querySelector(":scope > summary + *");
    if (!content) { details.open = shouldOpen; return; }
    if (details.dataset.animating === "1") return;
    details.dataset.animating = "1";
    const finish = (open) => { content.style.height = ""; content.style.overflow = ""; content.style.transition = ""; details.open = open; details.classList.remove("closing"); delete details.dataset.animating; };
    if (shouldOpen) {
      details.classList.remove("closing"); details.open = true;
      const h = content.scrollHeight;
      content.style.overflow = "hidden"; content.style.height = "0px";
      requestAnimationFrame(() => { content.style.transition = "height .22s ease"; content.style.height = h + "px"; });
      content.addEventListener("transitionend", function te(e) { if (e.propertyName === "height") { content.removeEventListener("transitionend", te); finish(true); } });
      setTimeout(() => { if (details.dataset.animating === "1") finish(true); }, 300);
    } else {
      details.classList.add("closing");
      const h = content.scrollHeight;
      content.style.overflow = "hidden"; content.style.height = h + "px";
      requestAnimationFrame(() => { content.style.transition = "height .22s ease"; content.style.height = "0px"; });
      content.addEventListener("transitionend", function te(e) { if (e.propertyName === "height") { content.removeEventListener("transitionend", te); finish(false); } });
      setTimeout(() => { if (details.dataset.animating === "1") finish(false); }, 300);
    }
  };
  document.querySelectorAll("details.manage-group summary").forEach(summary => {
    summary.addEventListener("click", (e) => { e.preventDefault(); const details = summary.parentElement; animate(details, !details.open); });
  });
};

const bindSimpleModals = () => {
  document.querySelectorAll("[data-open-modal]").forEach(btn => { btn.onclick = () => openSimpleModal(btn.dataset.openModal); });
  document.querySelectorAll("[data-close-modal]").forEach(btn => { btn.onclick = () => closeSimpleModal(btn.dataset.closeModal); });
  document.querySelectorAll(".modal-overlay[data-simple-modal]").forEach(m => {
    m.addEventListener("click", (e) => { if (e.target === m) closeSimpleModal(m.id); });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.querySelectorAll(".modal-overlay[data-simple-modal]:not(.hide)").forEach(m => closeSimpleModal(m.id));
  });
};

const bindPasswordModal = () => {
  const confirmBtn = $("passModalConfirm"), closeBtn = $("passModalClose"), modal = $("passModal"), input = $("passModalInput");
  if (!confirmBtn || !closeBtn || !modal || !input) return;
  confirmBtn.onclick = verifyPasswordAndConfirm;
  closeBtn.onclick = () => closePasswordConfirm(false);
  modal.onclick = (e) => { if (e.target === modal) closePasswordConfirm(false); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") verifyPasswordAndConfirm(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.classList.contains("hide")) { e.preventDefault(); closePasswordConfirm(false); } });
};

const bindKeyboardShortcuts = () => {
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) return;
    if (e.key!=="/" || e.ctrlKey || e.metaKey || !state.user || document.querySelector(".modal-overlay:not(.hide)")) return;
    const alvo = panelVisible("tu") ? $("procurarFicha") : null;
    if (alvo?.offsetParent) { e.preventDefault(); alvo.focus(); }
    else if (isChefeTurno() || state.profile?.gestor) {
      e.preventDefault();
      if (!panelVisible("manage")) switchTab("manage");
      mostrarGestao("consulta");
      if (!$("consulta").inert) $("findUser").focus();
    }
  });
};

const bindPullToRefresh = () => {
  let startY = 0, pulling = false;
  const app = $("app");
  if (!app) return;
  app.addEventListener("touchcancel",()=>{ pulling=false; },{passive:true});
  app.addEventListener("touchstart", (e) => {
    pulling=false;
    if (e.touches.length!==1 || e.target.closest("#tabs,input,select,textarea")) return;
    if (window.scrollY === 0) { startY = e.touches[0].clientY; pulling = true; }
  }, { passive: true });
  app.addEventListener("touchend", async (e) => {
    if (!pulling) return;
    const dy = (e.changedTouches[0]?.clientY || 0) - startY;
    pulling = false;
    if (dy > 80 && !registoPendente && !document.querySelector(".modal-overlay:not(.hide)")) {
      if (!ligado()) return toast("Liga-te à rede para atualizar os dados.","err");
      const currentTab = document.querySelector(".tab.on")?.dataset.x;
      // Evitar que um gesto apague um lote ou uma ficha em preparação.
      if ((currentTab==="manage" && $("cf").querySelector("input:checked")) ||
          (currentTab==="tu" && document.querySelector(".novo-op[open],#efEditar[open],#efProcesso[open],#efFiltros[open]")) ||
          (currentTab==="mv" && ocupadoCatalogo()) || currentTab==="au") return;
      toast("A atualizar…", "info", 1500);
      invalidateAllRegs(); invalidateMyRegs(); invalidateMoves(); invalidatePeople();
      let ok;
      if (currentTab === "reg") ok = await renderMine(true);
      else if (currentTab === "team") ok = await renderTeam();
      else if (currentTab === "manage") ok = await refreshManage();
      else if (currentTab === "ov") ok = await showOverview();
      else if (currentTab === "tu") ok = await mostrarTurnos(state.fichaUser);
      else if (currentTab === "mv") ok = await renderCordasManobras();
      if (ok!==false && !document.querySelector(".panel.on [data-repetir-painel]")) toast("Atualizado","ok",1500);
    }
  }, { passive: true });
};

// No telemóvel o teclado pode reduzir apenas a área visível da página.
const bindTecladoMovel = () => {
  const janela = window.visualViewport;
  if (!janela) return;
  const atualizar = () => {
    const campo = document.activeElement?.matches("input:not([type=checkbox]):not([type=radio]),textarea,select");
    const teclado = campo && janela.scale===1 && window.innerHeight - janela.height > 120;
    $("app").classList.toggle("teclado",!!teclado);
  };
  janela.addEventListener("resize",atualizar);
  document.addEventListener("focusin",atualizar);
  document.addEventListener("focusout",()=>requestAnimationFrame(atualizar));
};

let retomaEmCurso=null, ultimaRetoma=0, temporizadorRetoma, esperaRetoma="";
let retomaGuardada=false;
const seletoresRascunho=".novo-op,#efEditar,.ficha-acesso,#efProcesso,#mvEditor";
let valoresIniciais=new WeakMap(), alterados=new WeakSet();
const camposRascunho=el=>JSON.stringify([...el.querySelectorAll("input,select,textarea")].map(c=>
  [c.id,c.type==="checkbox"||c.type==="radio"?c.checked:c.value]));
function vigiarRascunhos(){
  const raiz=e=>e.target.closest?.(seletoresRascunho);
  document.addEventListener("focusin",e=>{
    const el=raiz(e);if(el&&!valoresIniciais.has(el))valoresIniciais.set(el,camposRascunho(el));
  },true);
  document.addEventListener("toggle",e=>{
    const el=e.target;
    if(!el.matches?.(seletoresRascunho))return;
    if(el.open&&!valoresIniciais.has(el))valoresIniciais.set(el,camposRascunho(el));
    if(!el.open&&el.matches(".novo-op"))queueMicrotask(()=>{valoresIniciais.delete(el);alterados.delete(el);});
  },true);
  for(const tipo of ["input","change"])document.addEventListener(tipo,e=>{
    const el=raiz(e);if(el)alterados.add(el);
  },true);
}
function rascunhoAlterado(el){
  return alterados.has(el)&&(!valoresIniciais.has(el)||valoresIniciais.get(el)!==camposRascunho(el));
}
// Nem toda a interação pendente é uma edição: a atualização pode esperar
// silenciosamente por um formulário vazio, uma pesquisa ou uma consulta modal.
function motivoRetoma(manual=false){
  if(document.querySelector("#confirmModal:not(.hide),#posModal:not(.hide)"))return "edicao";
  if(registos.emCurso()||registoPendente||[...document.querySelectorAll(".busy")].some(el=>el.getClientRects().length))return "esperar";
  if([...document.querySelectorAll(".panel.on")].some(p=>[...p.querySelectorAll(seletoresRascunho)].some(rascunhoAlterado)))return "edicao";
  if(!manual&&panelVisible("manage")&&($("cf").querySelector("input:checked")||state.selected.size))return "edicao";
  if(document.querySelector(".modal-overlay:not(.hide)")||$("origemModal")?.getClientRects().length||
     document.querySelector(".panel.on .novo-op[open],.panel.on #efEditar[open],#efProcesso[open]")||
     (panelVisible("mv")&&ocupadoCatalogo())||
     (document.activeElement?.matches("input:not([type=checkbox]):not([type=radio]),select,textarea")&&document.activeElement.closest(".panel.on")))return "esperar";
  return "";
}
function cancelarRetomaAdiada(){
  clearTimeout(temporizadorRetoma);temporizadorRetoma=null;retomaGuardada=false;esperaRetoma="";
  valoresIniciais=new WeakMap();alterados=new WeakSet();
}
function adiarRetoma(motivo){
  retomaGuardada=true;
  if(motivo==="edicao"){
    aviso("avisoDados","Dados por atualizar. Mantivemos o trabalho em curso. Quando terminares, atualiza os dados.");
    esperaRetoma="edicao";
  }else if(["edicao","rede"].includes(esperaRetoma)&&ligado()){
    aviso("avisoDados","");esperaRetoma="";
  }
  clearTimeout(temporizadorRetoma);
  // Só vigiar o ecrã local durante uma retoma adiada; não fazer pedidos repetidos.
  temporizadorRetoma=setTimeout(()=>{
    if(!state.user||!retomaGuardada)return;
    if(document.hidden||!ligado())return;
    const motivo=motivoRetoma();
    if(motivo||retomaEmCurso){adiarRetoma(motivo||"esperar");return;}
    retomar(true);
  },1200);
}

async function conferirPendentes(user) {
  const resultado=await registos.verificar();
  if (state.user!==user) return;
  mostrarDuvidas();
  if (!resultado) return toast("Não foi possível verificar os registos. Tenta novamente com ligação.","err");
  const {confirmados,total}=resultado;
  if (confirmados!==total) {
    aviso("avisoRegistos",`${confirmados} de ${total} confirmados nesta consulta. Confere o histórico antes de repetir. Nada foi reenviado.`);
    return;
  }
  const mensagem="Registos confirmados no histórico. Nada foi reenviado.";
  for (const id of ["rm","gm"]) {
    if ($(id).textContent.includes("por confirmar")) M(id,mensagem,"ok");
  }
  toast(mensagem,"ok");
}

async function retomar(forcar=false, manual=false) {
  if (document.hidden || !ligado()) return;
  const user=state.user;
  if (!user) return atualizarDia();
  if (retomaEmCurso===user) return;
  retomaEmCurso=user;
  try {
    const current=await loadProfile(user);
    if (state.user!==user) return;
    if (!current || ["id","ativo","role","turno_id","gestor"].some(k=>state.profile[k]!==current[k])) {
      resetAuth();
      location.reload();
      return;
    }
    const cursos=["versao_efetivo","equipa_cordas","equipa_rt","curso_rt","curso_ra","curso_ru","so_teleferico"].some(k=>state.profile[k]!==current[k]);
    state.profile=current;
    const pendentes=registos.pendentes();
    if (pendentes && !registos.emCurso()) await conferirPendentes(user);
    if (user!==state.user || document.hidden) return;
    await atualizarDia(forcar || retomaGuardada || pendentes>0 || cursos || Date.now()-ultimaRetoma>=60000 || !$("avisoDados").classList.contains("hide"),manual);
  } catch {
    if (user===state.user) {esperaRetoma="erro";aviso("avisoDados","Não foi possível confirmar o acesso. Verifica a ligação e atualiza os dados.");}
  } finally {
    if (retomaEmCurso===user) retomaEmCurso=null;
  }
}

const bindConnectivity = () => {
  window.addEventListener("online",()=>{ updateOnlineStatus(); retomar(true); });
  window.addEventListener("offline",()=>{
    updateOnlineStatus();
    ultimaRetoma=0;esperaRetoma="rede";
    if (state.user) aviso("avisoDados","Sem rede. Volta a verificar os dados quando recuperares a ligação.");
  });
  document.addEventListener("visibilitychange",()=>{ if (!document.hidden) retomar(); });
  window.addEventListener("pageshow",e=>{ if (e.persisted) retomar(true); });
  for (const id of ["avisoDados","avisoRegistos"]) {
    const b=$(id).querySelector("button");
    b.onclick=async ()=>{
      if (!ligado()) return toast("Liga-te à rede para verificar os dados.","err");
      b.disabled=true;
      try { await retomar(true,true); }
      finally { b.disabled=false; }
    };
  }
  vigiarRascunhos();
  updateOnlineStatus();
};

const bindAudit = () => {
  const monthInput = $("auditMonth");
  const gen = $("auditGen");
  const csv = $("auditCsv");
  if (!monthInput || !gen) return;
  monthInput.value = localDateKey().slice(0,7);
  gen.onclick = () => renderAuditReport(monthInput.value);
  if (csv) csv.onclick = () => exportAuditCSV();
};

const handleTuChange = async (sel) => {
  const uid = sel.dataset.u;
  const person = state.people.find(p => String(p.id) === String(uid));
  const val = Number(sel.value);
  if (val === person.turno_id) return;
  const ok = await openPasswordConfirm("Mover operacional",
    `Mover o nº ${person.numero_operacional} para outro turno? Cordas fica por definir no novo turno. A chefia dos turnos afetados será atualizada.`, "Mover");
  if (!ok) { await renderCordasTurnos(); return; }
  const patch = person.role === "chefe_turno" ? { turno_id: val, role: "operacional" } : { turno_id: val };
  const { error } = await db.from("profiles").update(patch).eq("id", uid).select("id").single();
  if (error) { await renderCordasTurnos(); return M("tum", error.message); }
  invalidatePeople();
  await renderCordasTurnos();
  M("tum", "Mudança aplicada.", "ok");
};

const fichaProtegida=p=>!!(p?.auth_id || p?.gestor || p?.role==="chefe_turno" || p?.role==="chefe_cordas");
const toastErroAuditoria=texto=>toast(texto,"err",5000);
const handleAuditReactivate = async (btn) => {
  const uid = btn.dataset.u, sessao=state.user;
  const p = state.people.find(x => String(x.id) === String(uid));
  if (!p) return toastErroAuditoria("Perfil não encontrado.");
  if (p.ativo !== false) return toastErroAuditoria("Este operacional já está ativo.");
  const clash = state.people.find(x => x.ativo !== false && String(x.numero_operacional) === String(p.numero_operacional) && String(x.id) !== uid);
  if (clash) return toastErroAuditoria(`O nº ${p.numero_operacional} já está em uso — altera primeiro o número de um dos dois.`);
  const confirmar=fichaProtegida(p)?openPasswordConfirm:confirmarRotina;
  const ok = await confirmar("Reativar operacional", `Reativar o nº ${p.numero_operacional} com os dados antigos?`, "Reativar");
  if (!ok || !isCordas() || state.user!==sessao || !btn.isConnected) return;
  const { error } = await db.from("profiles").update({ ativo: true }).eq("id", uid).eq("ativo",false).eq("versao_efetivo",p.versao_efetivo).select("id").single();
  if (error) return toastErroAuditoria(error.message);
  invalidatePeople();
  toast(`nº ${p.numero_operacional} reativado.`, "ok", 5000);
  await applyAuditFilters(true);
};

const handleAuditDelete = async (btn) => {
  const id = btn.dataset.i, sessao=state.user;
  const ok = await openPasswordConfirm("Eliminar registo", `${btn.dataset.desc}. A eliminação fica registada na auditoria.`, "Eliminar");
  if (!ok || !isCordas() || state.user!==sessao || !btn.isConnected) return;
  const numeric = /^\d+$/.test(id);
  const { error } = await db.from("registos").delete().eq("id", numeric ? Number(id) : id).select("id").single();
  if (error) return toastErroAuditoria(error.message);
  toast("Registo eliminado.", "ok");
  invalidateAllRegs(); invalidateMyRegs();
  await applyAuditFilters(true);
  if (panelVisible("team")) renderTeam();
  if (panelVisible("reg")) renderMine();
};

const validarEmailAcesso = (email,p) => {
  if (!EMAIL_CIDADE.test(email)) return "Indica um e-mail institucional @cm-lisboa.pt.";
  if (state.people.some(x=>x.id!==p?.id && x.email?.toLowerCase()===email)) return "E-mail já associado a outra ficha.";
  if (p?.auth_id && p.email?.toLowerCase()===email) return "Esta conta já está associada.";
};
const alterarAcesso = async retirar => {
  const p=personF(state.fichaUser), sessao=state.user;
  if (!p?.matricula || (retirar ? !p.auth_id : !p.ativo || p.role==="externo")) return;
  const email=retirar ? null : $("emailAcesso").value.trim().toLowerCase();
  const erro=!retirar && validarEmailAcesso(email,p);
  if (erro) return M("msgAcesso",erro);
  const titulo=retirar ? "Retirar acesso" : p.auth_id ? "Substituir conta" : "Associar conta";
  const texto=`Matrícula ${p.matricula} · n.º ${p.numero_operacional}. `+
    (p.auth_id ? `${p.email} perde o acesso. ` : "")+
    (email ? `${email} recebe uma ligação e terá acesso à ficha com as permissões atuais. ` : "")+
    "A ficha e o histórico mantêm-se.";
  if (!await openPasswordConfirm(titulo,texto,titulo) || state.user!==sessao || state.fichaUser!==p.id || !isCordas()) return;
  const {error,envio}=await gerirAcesso(p,email);
  if (state.user!==sessao) return;
  invalidatePeople();
  if (state.fichaUser!==p.id) return;
  await renderOperacionalFicha(p.id);
  if (error) return M("tum",error.message);
  if (envio) return M("tum","Conta associada. Envio por confirmar. Usa Reenviar link.");
  const msg=retirar ? "Acesso retirado. Ficha preservada." : "Conta associada. Ligação enviada.";
  M("tum",msg,"ok"); toast(msg,"ok");
};

const handleAddOperacional = async () => {
  const sessao=state.user;
  const mat=$("opMat").value.trim(), numero=$("opNum").value.trim();
  const companhia=$("opCompanhia").value, externo=companhia!=="CID";
  const turno=Number($("opTurno").value)||null;
  const permitir=!externo&&$("opAcesso").checked;
  const email=permitir?$("opEmail").value.trim().toLowerCase():"";
  const quartel=$("opQuartel").value.trim();
  const nome=$("opNome").value.trim();
  if (!/^[1-9]\d{3}$/.test(mat)) return M("tum","Indica uma matrícula de quatro algarismos.");
  const anterior=state.people.find(p=>String(p.matricula)===mat);
  if (anterior?.ativo) return M("tum",`Matrícula já registada no n.º ${anterior.numero_operacional}. Abre a ficha existente.`);
  if (!/^[1-9]\d{0,3}$/.test(numero)) return M("tum","Indica um número operacional de 1 a 9999.");
  if (state.people.some(p=>p.ativo && Number(p.numero_operacional)===Number(numero))) return M("tum","Esse número operacional já está em uso.");
  if (!anterior && nome.length<2) return M("tum","Indica o nome do operacional.");
  if (!companhias.includes(companhia)) return M("tum","Seleciona a companhia.");
  if (!externo && !turno) return M("tum","Indica o turno.");
  if (permitir && !anterior?.auth_id && !email) return M("tum","Indica o e-mail institucional para permitir o acesso.");
  if (anterior?.auth_id && email) return M("tum","Altera o acesso na ficha depois de a reativar.");
  const erro=email && validarEmailAcesso(email);
  if (erro) return M("tum",erro);
  const origem=externo && turno ? (await loadTurnos()).find(t=>t.id===turno)?.nome : null;
  const cursos=lerCursos("op");
  const dados={...cursos,companhia:externo?companhia:null,numero_operacional:numero,ativo:true,role:externo?"externo":"operacional",
    turno_id:externo?null:turno,veio_cid:false,quartel:externo?quartel||null:null,turno_origem:origem || null};
  const titulo=anterior?"Reativar ficha":"Criar ficha";
  const pessoa=anterior ? (anterior.nome || nomeFromEmail(anterior.email) || "Ficha existente") : nome;
  const destino=externo ? [companhia,quartel,origem].filter(Boolean).join(" · ") : `CID · Turno ${turno}`;
  const acesso=externo ? "Sem acesso enquanto externo." : anterior?.auth_id ?
    `A conta ${anterior.email} voltará a ter acesso.` : email ? `Enviar ligação para ${email}.` : "Sem conta de acesso.";
  const transferencia=anterior && ((anterior.role==="externo")!==externo || anterior.turno_id!==dados.turno_id ||
    (externo && (anterior.companhia!==companhia || anterior.turno_origem!==dados.turno_origem)));
  const confirmar=permitir||transferencia||fichaProtegida(anterior)
    ?openPasswordConfirm:confirmarRotina;
  const situacao=externo?"":(!anterior||transferencia||anterior.cordas_definido===false
    ?"Cordas por definir pelo chefe de turno. ":"Mantém a decisão de Cordas. ")+
    (cursos.qualificacoes.includes("rt")?"Inclui o teleférico. ":"");
  const ok=await confirmar(titulo,`${pessoa} · matrícula ${mat} · n.º ${numero} · ${destino}. ${situacao}${anterior?"Mantém o histórico. ":""}${acesso}`,titulo);
  if (!ok || sessao!==state.user || !isCordas()) return;
  if(anterior) dados.nome=nome || anterior.nome || null;
  const q=anterior ? db.from("profiles").update(dados).eq("id",anterior.id).eq("ativo",false).eq("versao_efetivo",anterior.versao_efetivo)
    : db.from("profiles").insert({...dados,matricula:Number(mat),nome});
  const {data,error}=await q.select("id").single();
  if (error) return M("tum",error.code==="23505" ? "Matrícula ou número em uso. Atualiza as fichas." : error.message);
  if (sessao!==state.user) return;
  invalidatePeople();
  const envio=email ? await gerirAcesso(data,email).catch(()=>({error:true})) : {};
  if (sessao!==state.user) return;
  const aviso=envio.error?" Acesso por confirmar. Abre a ficha antes de repetir.":
    envio.envio?" Conta associada. Usa Reenviar link na ficha.":"";
  const msg=`Ficha ${mat} ${anterior?"reativada com o histórico anterior":"criada"}.`+
    (aviso || (email?" Ligação enviada.":""));
  state.pesquisaFicha="";limparEfetivo();
  await renderCordasTurnos();
  M("tum",msg,aviso?"e":"ok"); toast(msg,aviso?"err":"ok",6000);
};

const openPosModal = (label, feitas=[]) => new Promise(resolve => {
  const box = $("posModal"), anterior = document.activeElement;
  $("posModalLabel").textContent = label;
  box.querySelectorAll(".pos-option").forEach(b=>{
    b.disabled = feitas.includes(Number(b.dataset.pos));
    b.setAttribute("aria-label",b.textContent+(b.disabled ? " · Já registada" : ""));
  });
  const done = value => {
    box.classList.add("hide");
    box.removeEventListener("click", click);
    document.removeEventListener("keydown", key);
    flags.cancelarPosicao=null;
    updateModalOverflow();
    anterior?.focus({preventScroll:true});
    resolve(value);
  };
  flags.cancelarPosicao=()=>done(null);
  const key = e => { if (e.key === "Escape") done(null); else manterFoco(e,box); };
  const click = e => {
    const b = e.target.closest(".pos-option");
    if (b && !b.disabled) done(Number(b.dataset.pos));
    else if (e.target === box || e.target.closest("#posModalClose")) done(null);
  };
  box.addEventListener("click", click);
  document.addEventListener("keydown", key);
  box.classList.remove("hide");
  updateModalOverflow();
  $("posModalClose").focus();
});

const openNumModal = (current) => new Promise(resolve => {
  const modal = $("numModal"); const input = $("numModalInput");
  input.value = current || "";
  input.placeholder = "Novo número operacional";
  const done = (val) => { modal.classList.add("hide"); resolve(val); };
  const ok = () => done(input.value.trim());
  const cancel = () => done(null);
  $("numModalOk").onclick = ok;
  $("numModalClose").onclick = cancel;
  modal.onclick = (e) => { if (e.target === modal) cancel(); };
  input.onkeydown = (e) => { if (e.key === "Enter") ok(); };
  modal.classList.remove("hide");
  setTimeout(() => input.focus(), 50);
});

const personF = (id) => state.people.find(p => String(p.id) === String(id));
const updatePerson = async (id, patch) => {
  const p = personF(id);
  if (!p) return { error: { message: "Pessoa não encontrada." } };
  return db.from("profiles").update(patch).eq("id", id).select("id").single();
};
const posTxt = (pos) => pos === 3 ? "T" : pos === 4 ? "VE" : String(pos);

const guardarPosicao = async (p,pos,ficha) => {
  const sessao=state.user, dia=localDateKey();
  const manobra=state.moves.find(isSpecialMove);
  if (!p || !sessao || !manobra || ![1,2,3,4].includes(pos)) return;
  if (!ligado()) return toast(semRede,"err");
  const ok=await openConfirm({title:"Registar posição",
    message:`Registar a posição ${posTxt(pos)} para o n.º ${p.numero_operacional} em ${formatDate(dia)}?`,
    confirmLabel:"Registar"});
  if (!ok || sessao!==state.user) return;
  if (dia!==localDateKey()) return toast("O dia mudou. Escolhe novamente a posição.","err");
  const res=await gravar([{user_id:p.id,manobra_id:manobra.id,realizado_em:dia,posicao:pos}]);
  if (sessao!==state.user) return;
  if (res.error) return toast(res.error.message,"err");
  invalidateAllRegs(); invalidateMyRegs();
  const texto=res.verificado ? "Posição confirmada no histórico." : res.inserted ? "Posição registada." : "Esta posição já está registada hoje.";
  toast(texto,"ok");
  if (ficha && panelVisible("tu") && state.fichaUser===p.id) await mostrarTurnos(p.id);
  else if (!ficha && panelVisible("ov")) await showOverview();
};
const handleTelePosReg = btn => guardarPosicao(personF(btn.dataset.u),Number(btn.dataset.pos),false);
const handleRegPosExterno = btn => {
  const p=personF(state.fichaUser);
  if (p?.role==="externo" && !p.turno_id) return guardarPosicao(p,Number(btn.dataset.pos),true);
};

const buildOrigemModal = () => {
  if ($("origemModal")) return;
  const wrap = document.createElement("div");
  wrap.id = "origemModal";
  wrap.style.cssText = "position:fixed;inset:0;background:rgba(11,37,64,.45);display:none;align-items:center;justify-content:center;z-index:1200;padding:16px";
  wrap.innerHTML = `
    <div style="background:var(--white);border-radius:14px;padding:16px;width:100%;max-width:340px;box-shadow:var(--shadow-soft)">
      <h3 style="margin:0 0 10px;color:var(--navy)">Turno</h3>
      <div class="field"><label>Turno<select id="origemSel"></select></label></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px">
        <button id="origemCancel" class="secondary" type="button">Cancelar</button>
        <button id="origemOk" class="primary" type="button">Guardar</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) wrap.style.display = "none"; });
  $("origemCancel").onclick = () => { wrap.style.display = "none"; };
};

const handleTurnoOrigem = async () => {
  const p = personF(state.fichaUser);
  if (!p || p.role !== "externo") return;
  const turnos = await loadTurnos();
  buildOrigemModal();
  const sel = $("origemSel");
  sel.innerHTML = `<option value="">Selecionar turno</option>` +
    turnos.map(t => `<option value="${t.id}">${escape(t.nome)}</option>`).join("");
  const atual = turnos.find(t => t.nome === (p.turno_origem || ""));
  sel.value = atual ? String(atual.id) : "";
  $("origemModal").style.display = "flex";
  $("origemOk").onclick = async () => {
    const t = turnos.find(x => x.id === Number(sel.value));
    if (!t) return M("tum", "Seleciona um turno.");
    $("origemModal").style.display = "none";
    if (t.nome===p.turno_origem) return;
    const ok=await openPasswordConfirm("Alterar turno de origem",`N.º ${p.numero_operacional} · Novo turno de origem: ${t.nome}.`,"Alterar");
    if (!ok || !isCordas() || state.fichaUser!==p.id) return;
    const { error } = await updatePerson(p.id, { turno_origem: t.nome });
    if (error) return M("tum", error.message);
    invalidatePeople();
    await renderOperacionalFicha(p.id);
    M("tum", `Turno ${t.nome} associado ao externo.`, "ok");
  };
};

async function trocarCompanhia(){
  const p=personF(state.fichaUser),sessao=state.user;
  if(!p?.ativo||!isCordas()) return;
  const valida=()=>sessao===state.user&&isCordas()&&state.fichaUser===p.id&&panelVisible("tu");
  const turnos=await loadTurnos();
  if(!valida())return;
  const atual=companhiaAtual(p), destino=$("companhiaDestino"), turno=$("companhiaTurno"),btn=$("companhiaOk");
  const opcoes=companhias.filter(c=>c!==atual);
  $("companhiaAtual").textContent=`N.º ${p.numero_operacional} · ${atual}`;
  destino.replaceChildren(new Option("Selecionar companhia",""),...opcoes.map(c=>new Option(c,c)));
  turno.replaceChildren(new Option("Selecionar turno",""),...turnos.map(t=>new Option(t.nome,t.id)));
  $("companhiaQuartel").value="";
  const atualizar=()=>{
    const cid=destino.value==="CID";
    $("companhiaQuartelWrap").classList.toggle("hide",cid||!destino.value);
    turno.closest("label").classList.toggle("hide",!destino.value);
    $("companhiaTurnoLabel").textContent=cid?"Turno na CID":"Turno de destino (opcional)";
    turno.required=cid;
    btn.disabled=!opcoes.includes(destino.value)||(cid&&!turno.value);
    const acesso=cid?(p.auth_id?"A conta associada voltará a ter acesso.":"A ficha continuará sem conta."):
      p.role==="externo"?"O acesso mantém-se suspenso.":"Sai do efetivo da CID e perde o acesso à app.";
    const equipa=cid?"O novo chefe de turno decide a participação em Cordas. ":
      p.equipa_rt?"Mantém a participação no teleférico. ":"";
    $("companhiaNota").textContent=destino.value?`${acesso} ${equipa}Mantém a matrícula, os cursos e o histórico.`:"A matrícula, os cursos e o histórico acompanham a ficha.";
  };
  destino.onchange=()=>{turno.value="";$("companhiaQuartel").value="";atualizar();};
  turno.onchange=atualizar;
  btn.onclick=async()=>{
    const companhia=destino.value, cid=companhia==="CID";
    const t=turnos.find(x=>x.id===Number(turno.value));
    if(!valida()||btn.disabled||!opcoes.includes(companhia)||(cid&&!t))return;
    const quartel=cid?null:$("companhiaQuartel").value.trim()||null;
    const patch={role:cid?"operacional":"externo",companhia:cid?null:companhia,
      turno_id:cid?t.id:null,turno_origem:cid?null:t?.nome||null,quartel,gestor:false,veio_cid:cid};
    const resumo=[companhia,t?.nome,quartel].filter(Boolean).join(" · ");
    closeSimpleModal("companhiaModal");
    const ok=await openPasswordConfirm("Trocar de companhia",
      `N.º ${p.numero_operacional} · ${atual} → ${resumo}. ${$("companhiaNota").textContent}`,"Confirmar troca");
    if(!valida()||!ok)return;
    btn.disabled=true;
    try{
      const {error}=await db.from("profiles").update(patch).eq("id",p.id).eq("ativo",true)
        .eq("versao_efetivo",p.versao_efetivo).select("id").single();
      if(error)throw error;
      invalidatePeople();invalidateAllRegs();invalidaRelatorio();
      if(!valida())return;
      await renderOperacionalFicha(p.id);
      toast(`N.º ${p.numero_operacional} · ${resumo}`,"ok");
    }catch{
      invalidatePeople();
      if(valida())toast("Atualiza a ficha e confirma a companhia antes de repetir.","err",6000);
    }
  };
  atualizar();
  openSimpleModal("companhiaModal");
  destino.focus();
}

const handleFichaRenumber = async () => {
  const p = state.people.find(x => String(x.id) === String(state.fichaUser));
  if (!p) return;
  const novo = await openNumModal(p.numero_operacional);
  if (!novo) return;
  const num = novo.replace(/\D/g, "");
  if (num.length < 1 || num.length > 4) return M("tum", "Indica um número entre 1 e 4 algarismos.");
  if (num === String(p.numero_operacional || "")) return M("tum", "O número já é esse.", "ok");
  const { data: livre, error: erroNumero } = await db.rpc("cid_numero_disponivel", { p_numero: num });
  if (erroNumero || livre == null) return M("tum", "Não foi possível verificar o número.");
  if (livre === false) return M("tum", "Esse número já está em uso.");
  const confirmar=fichaProtegida(p)?openPasswordConfirm:confirmarRotina;
  const ok = await confirmar("Alterar número", `Alterar o nº ${p.numero_operacional} para ${num}?`, "Alterar");
  if (!ok || !isCordas() || state.fichaUser!==p.id) return;
  const { error } = await updatePerson(p.id, { numero_operacional: num });
  if (error) return M("tum", error.message);
  invalidatePeople();
  await renderOperacionalFicha(p.id);
  M("tum", "Número atualizado.", "ok");
};

const handleFichaDesativar = async () => {
  const p = personF(state.fichaUser);
  if (!p) return;
  const tAntes = p.turno_id;
  if (String(p.id) === String(state.profile.id)) return M("tum", "Não podes desativar a tua própria conta aqui.");
  const msg = p.role === "externo"
    ? `${p.numero_operacional || "—"} ficará desativado e sai das vistas da app.`
    : `${p.numero_operacional || "—"} ficará desativado. O histórico mantém-se e pode ser reativado pela matrícula.`;
  const ok = await openPasswordConfirm("Desativar operacional", msg, "Desativar");
  if (!ok) return;
  const { error } = await updatePerson(p.id, { ativo: false, gestor: false });
  if (error) return M("tum", error.message);
  invalidatePeople();
  await renderCordasTurnos();
  M("tum", `${p.numero_operacional} desativado.`, "ok");
  toast(`${p.numero_operacional} desativado.`, "ok");
};

const openTurnoModal = async () => {
  const turnos = await loadTurnos();
  const p = state.people.find(x => String(x.id) === String(state.fichaUser));
  if (!p) return;
  $("turnoModalSel").innerHTML = turnos.filter(t => t.id !== p.turno_id).map(t => `<option value="${t.id}">${escape(t.nome)}</option>`).join("");
  $("turnoModal").classList.remove("hide");
};

const bindTurnoModal = () => {
  $("turnoModalClose").onclick = () => $("turnoModal").classList.add("hide");
  $("turnoModal").onclick = (e) => { if (e.target === $("turnoModal")) $("turnoModal").classList.add("hide"); };
  $("turnoModalOk").onclick = async () => {
    const p = state.people.find(x => String(x.id) === String(state.fichaUser));
    const val = Number($("turnoModalSel").value);
    if (!p || !val || val === p.turno_id) return;
    $("turnoModal").classList.add("hide");
    const ok = await openPasswordConfirm("Trocar de turno",
      `Mover o nº ${p.numero_operacional} para o turno ${val}? Cordas fica por definir no novo turno. Mantém o teleférico, os cursos e o acesso. A gestão do turno anterior termina.`, "Trocar");
    if (!ok) return;
    const patch = p.role === "chefe_turno" ? { turno_id: val, role: "operacional", gestor: false } : { turno_id: val, gestor: false };
    const { error } = await db.from("profiles").update(patch).eq("id", p.id).select("id").single();
    if (error) return M("tum", error.message);
    invalidatePeople();
    await renderOperacionalFicha(p.id);
    M("tum", "Turno atualizado.", "ok");
  };
};

const pendingPw = () => localStorage.getItem("cid_pending_pw");
const setPendingPw = (id) => localStorage.setItem("cid_pending_pw", String(id));
const clearPendingPw = () => localStorage.removeItem("cid_pending_pw");
const isRecoveryUrl = () => /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);

const bindAuthState = () => {
  db.auth.onAuthStateChange((event, session) => {
    if (state.user && session?.user && state.user.id !== session.user.id) {
      resetAuth();
      location.reload();
      return;
    }
    if (event === "PASSWORD_RECOVERY" && session?.user) {
      setPendingPw(session.user.id);
      showFirstAccess();
      return;
    }
    if (flags.signupInProgress) return;
    if (session?.user && !state.user) {
      if (isRecoveryUrl() || pendingPw() === String(session.user.id)) {
        setPendingPw(session.user.id);
        showFirstAccess();
      } else setTimeout(start, 0);
    } else if (!session && state.user) resetAuth();
  });
};

const showFirstAccess = () => {
  $("login").classList.add("hide");
  $("firstAccess").classList.remove("hide");
  M("am", "");
};

const bindFirstAccess = () => {
  // Recuperação pública removida — o reenvio de link é feito pelo Chefe das Cordas ("Reenviar link" na ficha).
  $("faForm").onsubmit = async (e) => {
    e.preventDefault();
    const pass = $("faPass").value;
    if (pass.length < 8) return M("fam", "A palavra-passe deve ter pelo menos 8 caracteres.");
    const { error } = await db.auth.updateUser({ password: pass });
    if (error) return M("fam", error.message);
    clearPendingPw();
    history.replaceState(null, "", location.pathname + location.search);
    $("firstAccess").classList.add("hide");
    M("am", "Palavra-passe definida. A entrar…", "ok");
    await start();
  };
};

const handleTornarChefeTurno = async () => {
  const p = personF(state.fichaUser);
  if (!p || p.ativo === false || p.role !== "operacional" || !isCordas()) return;
  const sessao=state.user;
  const ok = await openPasswordConfirm("Tornar chefe de turno",
    `O nº ${p.numero_operacional} passa a Chefe de turno T${p.turno_id}. O chefe atual passa a operacional.`,
    "Tornar chefe");
  if (!ok || state.user!==sessao || !isCordas() || state.fichaUser!==p.id) return;
  const { error } = await db.rpc("cid_chefe_turno", {p_uid:p.id,p_turno:p.turno_id});
  if (error) return M("tum", error.message);
  invalidatePeople();
  await renderOperacionalFicha(p.id);
  M("tum", `nº ${p.numero_operacional} é agora Chefe de turno T${p.turno_id}.`, "ok");
};

async function decidirCordas(botao){
  const sessao=state.user, ficha=botao.closest("[data-pessoa]");
  const p=state.people.find(x=>String(x.id)===ficha?.dataset.pessoa);
  if(!isChefeTurno()||!p||!membroCID(p)||p.turno_id!==state.profile.turno_id||botao.disabled)return;
  const incluir=botao.dataset.decidir==="true";
  if(!porDefinir(p)&&emCordas(p)===incluir)return;
  const atual=()=>sessao===state.user&&isChefeTurno()&&state.profile.turno_id===p.turno_id&&panelVisible("manage");
  const aviso=incluir&&p.tem_curso_cordas===false?" RU ou RA por confirmar.":"";
  const mensagem=incluir?"Passa a contar para a prontidão de Cordas.":"Os treinos ficam no histórico sem contar para a prontidão de Cordas.";
  const ok=await confirmarRotina(incluir?"Incluir na equipa de Cordas":"Fora da equipa de Cordas",
    `N.º ${p.numero_operacional} · ${mensagem} O teleférico mantém-se.${aviso}`,"Guardar");
  if(!ok||!atual()||!botao.isConnected)return;
  ficha.querySelectorAll("[data-decidir]").forEach(b=>b.disabled=true);
  try{
    const {error}=await db.rpc("cid_decidir_cordas",{p_uid:p.id,p_incluir:incluir,p_versao:p.versao_efetivo});
    if(error)throw error;
    if(sessao!==state.user)return;
    invalidatePeople();invalidateAllRegs();
    if(atual()){
      await refreshManage();
      toast(`N.º ${p.numero_operacional} · ${incluir?"Integra Cordas":"Não integra Cordas"}`,"ok");
    }
  }catch{
    if(!atual())return;
    invalidatePeople();
    await refreshManage();
    toast("Confirma o turno e a decisão atual antes de repetir.","err",6000);
  }finally{ficha.querySelectorAll("[data-decidir]").forEach(b=>b.disabled=false);}
}

const handleToggleGestor = async (uid) => {
  const p = state.people.find(x => String(x.id) === String(uid));
  if (!p || p.role !== "operacional" || p.ativo === false) return;
  if (!isChefeTurno() || state.profile?.turno_id !== p.turno_id) return;
  const novo = !p.gestor;
  const { error } = await db.rpc("cid_gerir", {p_uid:uid,p_acao:"gestor",p_valor:novo});
  if (error) { M("gm", error.message); $("gm").focus(); return; }
  p.gestor = novo;
  toast(novo ? `nº ${p.numero_operacional} agora tem acesso à Gestão.` : `nº ${p.numero_operacional} perdeu o acesso à Gestão.`, "ok", 5000);
  if (panelVisible("manage")) await refreshManage();
  if (panelVisible("tu")) await renderOperacionalFicha(uid);
};

const handleDeactivate = async (btn) => {
  const uid = btn.dataset.u;
  const p = state.people.find(x => String(x.id) === String(uid));
  if (!p || !isChief()) return;
  if (String(uid) === String(state.profile.id)) return M("gm", "Não podes desativar a tua própria conta aqui.");
  const ok = await openPasswordConfirm("Desativar operacional",
    `${p.numero_operacional || "—"} ficará desativado e sai das vistas da app. O histórico mantém-se. O Chefe das Cordas pode reativar a conta na ficha.`, "Desativar");
  if (!ok) return;
  const { error } = await db.rpc("cid_gerir", {p_uid:uid,p_acao:"ativo",p_valor:false});
  if (error) { M("gm",error.message); $("gm").focus(); return; }
  invalidatePeople();
  await refreshManage();
  if (!$("gm").querySelector("[data-repetir-painel]")) M("gm", `${p.numero_operacional} desativado.`, "ok");
  $("gm").focus();
};

// Renovar as datas civis mesmo numa PWA que fica aberta de um dia para o outro.
let diaVisivel = localDateKey(), temporizadorDia;
const atualizarDia = async (novasDatas=false, manual=false) => {
  const hoje = localDateKey();
  const mudou = diaVisivel !== hoje;
  diaVisivel = hoje;
  clearTimeout(temporizadorDia);
  const ateAmanha = Date.parse(inicioLisboa(diaSeguinte(hoje))) - Date.now();
  temporizadorDia = setTimeout(() => {
    if (!document.hidden) atualizarDia();
  },Math.max(1000,ateAmanha+100));
  if (!mudou && !novasDatas) return;
  for (const id of ["findDate","customDate"]) if ($(id)) $(id).max = hoje;
  if (!state.user || !state.profile) return;
  if (panelVisible("manage") && mudou) syncBatch();
  if (!ligado()) {esperaRetoma="rede";aviso("avisoDados","Dados por atualizar. Verifica a ligação.");return;}
  const motivo=motivoRetoma(manual);
  if(motivo){adiarRetoma(motivo);return;}
  retomaGuardada=false;clearTimeout(temporizadorRetoma);

  const sessao = state.user;
  const aberto = document.querySelector(".panel.on .ip[open]");
  const alvo = aberto?.parentElement.id;
  const selecao = aberto?.querySelector(".ip-pessoa")?.value;
  const vista = aberto?.querySelector('[data-vista][aria-pressed="true"]')?.dataset.vista;
  invalidatePeople(); invalidateAllRegs(); invalidateMyRegs(); invalidateMoves();
  const painelAtivo=document.querySelector(".panel.on");
  if(!painelAtivo)return;
  const uid=state.fichaUser;
  const guarda=()=>sessao===state.user&&painelAtivo?.classList.contains("on")&&uid===state.fichaUser&&!motivoRetoma(manual);
  const detalhes=[...painelAtivo.querySelectorAll("details[id],details.ficha-acesso")].map(el=>[el.id||".ficha-acesso",el.open]);
  try {
    let ok;
    if (panelVisible("reg")) ok=await renderMine(false,true,guarda);
    else if (panelVisible("team")) ok=await renderTeam(guarda);
    else if (panelVisible("ov")) ok=await showOverview(guarda);
    else if (panelVisible("tu")) ok=await mostrarTurnos(state.fichaUser,guarda);
    else if (panelVisible("manage")) ok=await refreshManage(false,guarda);
    else if (panelVisible("mv")) ok=await renderCordasManobras(false,guarda);
    else if (panelVisible("au")) ok=await applyAuditFilters(false,true);
    else return;
    if (sessao!==state.user || !painelAtivo?.classList.contains("on")) return;
    if(ok===null){adiarRetoma(motivoRetoma(manual)||"esperar");return;}
    if(panelVisible("tu"))for(const [id,aberto] of detalhes){
      const el=id.startsWith(".")?painelAtivo.querySelector(id):$(id);
      if(el?.matches("details")&&!el.matches(".novo-op,#efEditar,#efProcesso,#mvEditor"))el.open=aberto;
    }
    if (ok===false || painelAtivo.querySelector("[data-repetir-painel]")) throw new Error("Leitura incompleta.");
    ultimaRetoma=Date.now();
    esperaRetoma="";retomaGuardada=false;clearTimeout(temporizadorRetoma);
    aviso("avisoDados","");
    if (manual) toast("Dados atualizados.","ok");
    if (state.user !== sessao || !alvo) return;
    const painel = $(alvo)?.querySelector(".ip");
    if (!painel || !painel.closest(".panel.on")) return;
    const filtro = painel.querySelector(".ip-pessoa");
    if (selecao && filtro) {
      if (![...filtro.options].some(o=>o.value===selecao)) return;
      filtro.value = selecao;
    }
    if (vista) painel.querySelector(`[data-vista="${vista}"]`)?.click();
    painel.open = true;
  } catch {
    if (state.user===sessao) {esperaRetoma="erro";aviso("avisoDados","Não foi possível atualizar os dados. Confirma a ligação e tenta novamente.");}
  }
};

const init = async () => {
  applyLegend();
  bindInfoPopovers();
  bindConfirmModal();
  bindFirstAccess();
  bindLogin();
  bindForms();
  bindDelegated();
  bindDetailsTransitions();
  bindSimpleModals();
  bindPasswordModal();
  bindTransferModal();
  bindKeyboardShortcuts();
  bindPullToRefresh();
  bindConnectivity();
  bindTecladoMovel();
  bindAudit();
  bindTurnoModal();

  bindAuthState();
  atualizarDia();
  document.dispatchEvent(new Event("cid:pronto"));

  const findDate = $("findDate"), customDate = $("customDate");
  if (findDate) findDate.max = localDateKey();
  if (customDate) { customDate.max = localDateKey(); customDate.required = false; }

  const { data: { session } } = await db.auth.getSession();
  if (session?.user) {
    if (isRecoveryUrl() || pendingPw() === String(session.user.id)) {
      setPendingPw(session.user.id);
      showFirstAccess();
    } else setTimeout(start, 0);
  }
};

init().catch(()=>{
  M("am","Não foi possível abrir a sessão. Verifica a ligação e volta a carregar a aplicação.");
  $("falhaArranque").classList.remove("hide");
});
