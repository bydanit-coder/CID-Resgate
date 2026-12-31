import {montarEfetivo,ligarFicha,resumoFicha,avisoResumo} from "./efetivo-ui.js";
import {criarModalCursos} from "./cursos.js";
import {segue,dispositivo,avisos,ordemNumero,separarCordas,filtrosLote,noFiltroLote} from "./efetivo.js";
import {emCordas,emRT,porDefinir,estadoCordas,podeTreinar,membroCID} from "./prontidao.js";
import { apresentarRelatorio } from "./relatorios.js";
import { prepararAuditoria, filtrarAuditoria, csvAuditoria, validarIntervalo } from "./auditoria.js";
import { situacaoHoje, prepararLoteModo, posicoesLote, contagem, excecoes, avisoPontuais } from "./registo.js";
import { nomePosicao } from "./instrucao.js";
import { montarPainel } from "./painel.js";
import { inicioJanela, frequencias } from "./instrucao.js";
import { hoje, validadeCurso, periodo, inicioLisboa, iso } from "./datas.js";
import { aplicavel, selecionar, interno, prontidao, percentagem, corIndice, teleferico,
  criarEstado, acumular, media, resultado } from "./prontidao.js";
import { historico, relatorio } from "./historico.js";
/**
 * @module ui
 * Renderização, modais, feedback, skeletons, anel de prontidão
 */
import { state, tokens, flags, invalidatePeople } from "./state.js";
import { sqlRestauro, verificarCopia } from "./backup.js";
import { db, fetchAllPages, loadMoves, loadPeople, loadTurnos, loadSpecialAssignments, loadLatestAll, loadMyData, loadExternos, visibleTurnoId } from "./api.js";
import {
  escape, isSpecialMove, byName, formatDate, localDateKey, nextDateKey,
  daysSince, statusOrder,
  pairKey, FIND_PAGE, MINE_PAGE,
  estadoFromRecord, daysForRecord, isFutureRecord
} from "./utils.js";

const $ = (id) => document.getElementById(id);

export const M = (id, text, type = "e") => {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = text ? "msg " + type : "msg";
};

export const S = (id, items, placeholder) => {
  $(id).innerHTML = `<option value="">${placeholder}</option>` +
    items.map(x => `<option value="${x.id}">${escape(x.nome)}</option>`).join("");
};

export const setBtnBusy = (btn, busy, label) => {
  if (!btn) return;
  if (busy) {
    btn.dataset.busyLabel = btn.textContent;
    btn.disabled = true;
    btn.classList.add("busy");
    if (label) btn.textContent = label;
  } else {
    btn.disabled = false;
    btn.classList.remove("busy");
    if (btn.dataset.busyLabel !== undefined) btn.textContent = btn.dataset.busyLabel;
    delete btn.dataset.busyLabel;
  }
};

export const toast = (msg, type = "info", ms = 3500) => {
  const container = $("toastContainer");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity .3s ease";
    setTimeout(() => el.remove(), 300);
  }, ms);
};

export const announce = (msg) => {
  const el = $("announcer");
  if (!el) return;
  el.textContent = "";
  requestAnimationFrame(() => { el.textContent = msg; });
};

export const updateOnlineStatus = () => {
  const banner = $("offlineBanner");
  if (!banner) return;
  banner.classList.toggle("show", !navigator.onLine);
  state.online = navigator.onLine;
};

export const applyLegend = () => {
  const INFO_LEGEND = `<div class="info-wrap"><button class="info-btn" type="button" aria-label="Legenda do código de cores" aria-expanded="false">i</button><div class="info-pop hide"><div class="info-item"><i class="dot dg"></i><span>Verde: até 2 meses</span></div><div class="info-item"><i class="dot dy"></i><span>Amarelo: até 5 meses</span></div><div class="info-item"><i class="dot dr"></i><span>Vermelho: até 8 meses</span></div><div class="info-item"><i class="dot dk"></i><span>Preto · mais de 8 meses ou sem registo</span></div><div style="font-size:.74rem;margin-top:6px">Índices de prontidão<br>Verde ≥ 75% · Amarelo ≥ 50%<br>Vermelho ≥ 25% · Preto &lt; 25%</div></div></div>`;
  document.querySelectorAll(".legend-slot").forEach(el => el.innerHTML = INFO_LEGEND);
};

/* ================= SKELETON LOADING ================= */
export const skList = (n = 4, h = 44) =>
  Array.from({ length: n }, () => `<div class="skeleton" style="height:${h}px"></div>`).join("");
export const skTeam = () => skList(4, 68);
export const skStatus = () => skList(4, 44);

/* ================= ANEL DE PRONTIDÃO + CONTADOR ================= */
const estadosPratica = {g:"Verde",y:"Amarelo",r:"Vermelho",k:"Preto"};
const barraProntidao = valor => `<span class="g-barra" data-cor="${corIndice(valor)}" aria-hidden="true"><i style="width:${valor ?? 0}%"></i></span>`;

// A prontidão global continua a dar o mesmo peso a cada operacional.
// As médias de área são independentes e servem também de atalhos para a lista.
function resumoProntidao(pessoal, pessoas, dados, ref) {
  const arco = $(pessoal ? "meuRingFg" : "ringFg");
  const total = pessoas && prontidao(pessoas,state.moves,dados,ref);
  const pct = total?.pct, destino = $(pessoal ? "areasMinhas" : "areasEquipa");
  arco.style.strokeDashoffset = String(2*Math.PI*52*(1-(pct??0)/100));
  arco.style.stroke = CORES[corIndice(pct)]?.bd || "var(--line)";
  $(pessoal ? "meuRingPct" : "ringPct").textContent=percentagem(pct);
  destino.innerHTML = pessoas ? [["cordas","Cordas"],["tele","Teleférico"]].map(([area,nome])=>{
    const lista=state.moves.filter(m=>isSpecialMove(m)===(area==="tele"));
    const indice=prontidao(pessoas,lista,dados,ref);
    if (!lista.length || (pessoal && !indice.elegiveis)) return "";
    const valor=percentagem(indice.valor);
    const rotulo = indice.elegiveis ? valor : "Sem elegíveis";
    return `<button type="button" class="op-indice" data-ir-area="${area}" aria-label="${nome} · ${rotulo}. Ir para as manobras">
      <span>${nome}</span><strong>${valor}</strong>${barraProntidao(indice.valor)}<i class="op-seta" aria-hidden="true"></i>
    </button>`;
  }).join("") || '<small>Sem manobras atribuídas.</small>' : "";
  if (pessoal) return;
  const legenda=$("teamReadiness");
  if (!total?.total) {
    legenda.textContent="Sem elegíveis.";
    return;
  }
  legenda.innerHTML = `<div class="op-efetivo"><strong>${elegiveis(total)}</strong><span>${total.total} ${total.total===1?"avaliação":"avaliações"}</span></div>
    <div class="op-estados">${Object.entries(estadosPratica).map(([cor,nome])=>
      `<div><b>${total[cor]}</b><span><i class="dot d${cor}" aria-hidden="true"></i>${nome}</span></div>`
    ).join("")}</div>`;
}

export function manterFoco(e, modal) {
  if (e.key !== "Tab") return;
  const botoes = [...modal.querySelectorAll("button:not(:disabled)")];
  const inicio = botoes[0], fim = botoes.at(-1);
  if (!modal.contains(document.activeElement) || (e.shiftKey ? document.activeElement===inicio : document.activeElement===fim)) {
    e.preventDefault();
    (e.shiftKey ? fim : inicio)?.focus();
  }
}

export const repetir = (id, texto) => `<div class="repetir" role="alert">
  <span>${escape(texto)}</span><button type="button" class="secondary" data-repetir-painel="${id}">Tentar novamente</button></div>`;

/* ================= MODAL DE CONFIRMAÇÃO ================= */
export const openConfirm = ({ title = "Confirmar", message = "", confirmLabel = "Confirmar" } = {}) =>
  new Promise(resolve => {
    const modal = $("confirmModal");
    if (!modal) { resolve(confirm(message)); return; }
    if (flags.confirmResolver) return resolve(false);
    const anterior = document.activeElement;
    flags.confirmResolver = v => { anterior?.focus({preventScroll:true}); resolve(v); };
    $("confirmTitle").textContent = title;
    $("confirmMsg").textContent = message;
    $("confirmOk").textContent = confirmLabel;
    modal.classList.remove("hide");
    modal.style.zIndex = "1300";
    updateModalOverflow();
    modal.querySelector(".modal-body").scrollTop = 0;
    $("confirmCancel").focus({preventScroll:true});
  });

// Tarefas de rotina da chefia sem alteração de contas ou permissões.
export const confirmarRotina = (title,message,confirmLabel) =>
  openConfirm({title,message,confirmLabel});

export const bindConfirmModal = () => {
  const modal = $("confirmModal");
  if (!modal) return;
  const done = (v) => {
    if (flags.confirmResolver) { flags.confirmResolver(v); flags.confirmResolver = null; }
    modal.classList.add("hide");
    updateModalOverflow();
  };
  $("confirmOk").onclick = () => done(true);
  $("confirmCancel").onclick = () => done(false);
  $("confirmClose").onclick = () => done(false);
  modal.onclick = (e) => { if (e.target === modal) done(false); };
  document.addEventListener("keydown", (e) => {
    if (modal.classList.contains("hide")) return;
    if (e.key === "Escape") {e.preventDefault();done(false);}
    else manterFoco(e,modal);
  });
};

const BIN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>`;
const CHIEF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
const POWER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>`;

const MENU = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:20px;height:20px"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`; 
export const ICONS = { BIN, CHIEF, POWER, MENU };

export const isCordas = () => state.profile?.role === "chefe_cordas";
export const isChefeTurno = () => state.profile?.role === "chefe_turno";
export const isChief = () => isCordas() || isChefeTurno();
export const panelVisible = (name) => $(name)?.classList.contains("on");
export const userIsTeleferico = (uid) => state.specialAssignments.has(String(uid));
export const isSpecialMoveId = (id) => state.specialMove && String(state.specialMove.id) === String(id);

const elegiveis = m => m.elegiveis ? (m.elegiveis === 1 ? "1 elegível" : m.elegiveis + " elegíveis") : "Sem elegíveis";
const metricsForPeople = (people, moves = state.moves) => prontidao(people,moves,state);
const dadosRT = id => teleferico(id,state.telePosData);
const resumoRT = rt => percentagem(rt.valor) + (rt.emFalta.length
  ? " · Sem registo em " + rt.emFalta.map(posLabel).join(", ") : " · 4 posições com registo");

export const applicableMovesForUser = uid => {
  const p = state.people.find(p => String(p.id) === String(uid));
  if (!p) return [];
  return state.moves.filter(m => podeTreinar(p,m)).sort((a,b) => Number(isSpecialMove(a))-Number(isSpecialMove(b)) || byName(a,b));
};

// Mantém a ordem própria de cada lista dentro de cada área.
const simbolosArea = {
  cordas:'<path d="M9 10 14 4a4 4 0 0 1 7 3l-2 8a9 9 0 0 1-10 6l-3-1a4 4 0 0 1-2-6l1-1"/><path d="m4 14 8-8M6.5 10 9 12.5M9 7.5l2.5 2.5M7 17l3 1a6 6 0 0 0 6-4l1-4"/>',
  tele:'<path d="m2 6 20-4M12 4v5m-4 0h8a4 4 0 0 1 4 4v5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-5a4 4 0 0 1 4-4ZM4 16h16m-8-7v7"/>'
};
const iconeArea = area => `<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${simbolosArea[area]}</svg>`;
function porArea(itens, desenhar, especial=isSpecialMove, navegavel=false) {
  const cordas = [], tele = [];
  for (const item of itens) (especial(item) ? tele : cordas).push(item);
  const secoes = [["cordas","Resgate com cordas",cordas],["tele","Teleférico",tele]].map(([area,titulo,grupo])=>
    grupo.length ? `<section class="area-manobras" data-area="${area}"><h3${navegavel?' tabindex="-1"':""}>${navegavel?iconeArea(area):""}${titulo}</h3>${grupo.map(desenhar).join("")}</section>` : ""
  ).join("");
  const voltar = navegavel && itens.length>6 ? '<button class="op-voltar" type="button" data-ir-resumo>Voltar ao resumo</button>' : "";
  return secoes+voltar;
}

const diasCurtos = n => !Number.isFinite(n) || n<0 ? "—" : n===0 ? "Hoje" : n+" d";

const ultimaPratica = (dt,ref) => {
  if (!dt) return "Sem registo";
  const n = daysSince(dt,ref);
  return n===0 ? "Hoje" : n===1 ? "Ontem" : formatDate(dt)+" · há "+n+" dias";
};

const cartaoRegisto = (m, meus, ref, atual) => {
  const tele = isSpecialMove(m);
  const dt = meus.latestAll.get(pairKey(state.profile.id,m.id));
  const rt = tele && teleferico(state.profile.id,meus.telePosData,ref);
  const cor = tele ? rt.cor : estadoFromRecord(dt)[0];
  const subtitulo = tele ? percentagem(rt.valor)+" de prontidão" : ultimaPratica(dt,ref);
  const acao = atual.feito ? "Registada" : tele ? "Posição" : "Registar";
  const icone = atual.feito ? "m5 12 4 4L19 6" : "M5 12h14M12 5v14";
  const opcoes = tele ? `<span class="reg-posicoes">${rt.pos.map((item,i)=>{
    const nome=nomePosicao(i+1);
    const dias=item.data ? daysSince(item.data,ref) : null;
    return `<span class="status-${item.cor}" title="${ultimaPratica(item.data,ref)}"><b>${nome}</b>${diasCurtos(dias)}</span>`;
  }).join("")}</span>` : "";
  return `<button type="button" class="reg-cartao${tele?" reg-tele":""}" data-manobra="${escape(m.id)}"
    ${atual.feito?"disabled":'aria-haspopup="dialog"'}>
    <span class="reg-texto"><strong>${escape(m.nome)}</strong>
      <small><i class="dot d${cor}" role="img" aria-label="${estadosPratica[cor]}"></i>${subtitulo}</small></span>
    <span class="reg-acao"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="${icone}"/></svg>${acao}</span>
    ${opcoes}</button>`;
};

export const renderMine = async (force = false, manterLista = false, guarda=null) => {
  const token = ++tokens.mine;
  $("rf").setAttribute("aria-busy","true");
  $("diaRegisto").textContent = "Hoje · "+formatDate(localDateKey());
  $("totalHoje").disabled = true;
  if (!manterLista) {
    $("planoMeu").replaceChildren();
    resumoProntidao(true,null);
    $("totalHoje").textContent = "A carregar…";
    $("mineArea").classList.add("hide");
    $("myStatus").innerHTML = skStatus();
    $("mine").innerHTML = skList(3,40);
  }
  try {
    if (force) state.myPage = 1;
    await Promise.all([loadMoves(), loadMyData(force), loadSpecialAssignments()]);
    if (token !== tokens.mine) return;
    if(guarda&&!guarda()){ $("totalHoje").disabled=false;return null;}
    renderMineDom();
  } catch (_) {
    if (token !== tokens.mine) return;
    if(guarda&&!guarda()){ $("totalHoje").disabled=false;return null;}
    $("planoMeu").replaceChildren();
    resumoProntidao(true,null);
    $("totalHoje").textContent = "Indisponível";
    $("totalHoje").removeAttribute("aria-label");
    $("mineCount").textContent = "Indisponível";
    $("mine").innerHTML = '<p class="empty">Não foi possível carregar.</p>';
    $("myStatus").innerHTML = repetir("reg","Não foi possível obter as tuas manobras. Verifica a ligação.");
    $("minePager").classList.add("hide");
    return false;
  } finally {
    if (token === tokens.mine) $("rf").removeAttribute("aria-busy");
  }
  return true;
};

// A escolha da área só afeta o histórico. As avaliações usam sempre todos os registos.
export const rerenderMinePage = () => {
  const filtro = $("mineArea");
  const eTele = r => isSpecialMoveId(r.manobra_id) || isSpecialMove(r.manobras) || r.posicao != null;
  const misto = state.myRows.some(eTele) && state.myRows.some(r=>!eTele(r));
  filtro.classList.toggle("hide",!misto);
  if (!misto) filtro.value = "";
  const registos = filtro.value ? state.myRows.filter(r=>eTele(r)===(filtro.value==="tele")) : state.myRows;
  const total = registos.length;
  const pages = Math.max(1, Math.ceil(total / MINE_PAGE));
  if (state.myPage > pages) state.myPage = pages;
  const start = (state.myPage - 1) * MINE_PAGE;
  const pageRows = registos.slice(start, start + MINE_PAGE);
  $("mineCount").textContent = filtro.value ? contagem(total)+" · "+filtro.selectedOptions[0].textContent : contagem(total);
  $("mine").innerHTML = pageRows.length
    ? pageRows.map(x => `<div class="mine-row"><strong>${escape(x.manobras?.nome || "—")}${x.posicao ? " · " + escape(posLabel(x.posicao)) : ""}</strong><small>${formatDate(x.realizado_em)}</small></div>`).join("")
    : '<p class="empty">Ainda não tens registos.</p>';
  const pager = $("minePager");
  pager.classList.toggle("hide", total <= MINE_PAGE);
  $("minePageInfo").textContent = `Página ${pages ? state.myPage : 1} de ${pages}`;
  $("minePrev").disabled = state.myPage <= 1;
  $("mineNext").disabled = state.myPage >= pages;
};

const renderMineDom = () => {
  rerenderMinePage();
  const applicable = applicableMovesForUser(state.profile?.id);
  const ref = localDateKey(), meus = criarEstado();
  for (const r of state.myRows) acumular(meus, { ...r, user_id:state.profile.id }, ref);
  const alertas=state.profile ? avisos(state.profile,ref) : [];
  $("avisoCursosMeu").textContent=alertas.length ? alertas.join(" · ") + ". Confirma os dados com o Chefe das Cordas." : "";
  $("avisoCursosMeu").classList.toggle("hide",!alertas.length);
  const meuPerfil = state.people.find(p=>String(p.id)===String(state.profile.id));
  if (meuPerfil && interno(meuPerfil)) {
    painelInstrucao("planoMeu", [{...state.profile,...meuPerfil}], { meu:true, estado:meus, ref });
  } else $("planoMeu").replaceChildren();
  const diarias = state.myRows.filter(r=>r.realizado_em===ref);
  $("diaRegisto").textContent = "Hoje · "+formatDate(ref);
  $("diaRegisto").dateTime = ref;
  $("totalHoje").disabled = false;
  $("totalHoje").textContent = contagem(diarias.length);
  $("totalHoje").setAttribute("aria-label",contagem(diarias.length)+" hoje. Abrir histórico.");
  resumoProntidao(true,meuPerfil ? [meuPerfil] : [],meus,ref);
  if(meuPerfil&&!emCordas(meuPerfil)){
    if(!emRT(meuPerfil)) $("areasMinhas").textContent="Fora da prontidão";
    const nota=document.createElement("small");
    nota.className="op-pontual";
    nota.textContent="Podes registar treinos de Cordas. Ficam no teu histórico sem contar para a prontidão.";
    $("areasMinhas").append(nota);
  }
  $("myStatus").innerHTML = porArea(applicable, m => cartaoRegisto(m,meus,ref,situacaoHoje(m,diarias,ref)),isSpecialMove,true)
    || '<p class="empty">Sem manobras atribuídas. Confirma a tua ficha com a chefia.</p>';
};

const renderTeamUserFilter = () => {
  const container = $("teamUserFilter");
  if (!container) return;
  const n = state.selectedTeamUsers.size;
  $("filtroEquipa").querySelector(".tipo-tele").classList.toggle("hide",!state.people.some(teleBadge));
  $("teamSelection").textContent = n ? [...state.selectedTeamUsers].map(id=>{
    const p = state.people.find(p=>String(p.id)===id);
    return p?.numero_operacional || p?.nome || "—";
  }).join(" · ") : "Todo o turno";
  $("clearTeamFilter").classList.toggle("hide", !n);
  if (!state.people.length) { container.innerHTML = '<p class="empty">Sem operacionais.</p>'; return; }
  container.innerHTML = selecionar(state.people).map(p => {
    const uid = String(p.id);
    const checked = state.selectedTeamUsers.has(uid) ? " checked" : "";
    const bd = teleBadge(p);
    return `<label class="team-filter-chip"><input type="checkbox" class="team-user-check" data-u="${escape(uid)}"${checked}>
      <span>${escape(p.numero_operacional || p.nome || "—")}</span>${bd ? `<small title="${bd.d}">${bd.t}</small>` : ""}</label>`;
  }).join("");
};

const ringSVG = (pct, size = 76, sw = 8) => {
  if (pct == null) return `<div class="ring" data-empty="true" aria-label="Sem elegíveis" style="--p:0;--col:var(--line);--sw:${sw}px;width:${size}px;height:${size}px"><strong style="z-index:1">—</strong></div>`;
  const col = pct >= 75 ? "var(--green)" : pct >= 50 ? "var(--yellow)" : pct >= 25 ? "var(--red)" : "var(--black)";
  return `<div class="ring" data-p="${pct}" style="--p:${pct};--col:${col};--sw:${sw}px;width:${size}px;height:${size}px"><span class="ring-txt" data-pct="${pct}" style="font-size:${size/4.4}px">${percentagem(pct)}</span></div>`;
};
const ringWithBadge = (pct, size, sw, label) => `<div style="position:relative;display:inline-flex">${ringSVG(pct, size, sw)}<span style="position:absolute;top:-4px;left:-6px;background:var(--mast);color:white;border-radius:8px;padding:1px 6px;font-size:.62rem;font-weight:800;letter-spacing:.4px;box-shadow:0 1px 3px rgba(8,35,63,.3)">${escape(label)}</span></div>`;

const CORES = { g: { bg: "var(--green-bg)", bd: "var(--green)" }, y: { bg: "var(--yellow-bg)", bd: "var(--yellow)" }, r: { bg: "var(--red-soft)", bd: "var(--red)" }, k: { bg: "var(--black-bg)", bd: "var(--black)" } };

const cursoCor = d => CORES[validadeCurso(d).cor];

const extTag = (p) => {
  const q = String(p.quartel || "").trim();
  const tag = q ? q.slice(0, 3).toUpperCase() : "EXT";
  return p.turno_origem ? `${tag}·${p.turno_origem}` : tag;
};
document.addEventListener("click", (e) => {
  const vchip = e.target.closest(".val-chip");
  if (!vchip) return;
  openCursoHist(vchip.dataset.u, vchip.dataset.c);
});
document.addEventListener("click", (e) => {
  const btn = e.target.closest("#extToggle");
  if (!btn) return;
  const rest = $("extRest");
  if (!rest) return;
  const hidden = rest.classList.toggle("hide");
  btn.textContent = hidden ? `Mostrar todos (${btn.dataset.total})` : "Mostrar só RT";
});
const valChip = (c) => {
  const col = cursoCor(c.d);
  const p = c.p;
  const tag = p.role === "externo" ? extTag(p) : (p.turno_id ? "T" + p.turno_id : "");
  return `<button type="button" class="val-chip" data-u="${p.id}" data-c="curso_${String(c.lab).toLowerCase()}" style="display:flex;flex-direction:column;align-items:center;gap:2px;border:1px solid ${col.bd};color:${col.bd};background:${col.bg};border-radius:10px;padding:6px 2px;font-size:.91rem;font-weight:750;line-height:1.25;text-align:center;min-width:0;min-height:56px;overflow-wrap:anywhere;cursor:pointer;box-shadow:none">
    <span>${escape(p.numero_operacional || "—")}${tag ? " · " + escape(tag) : ""}</span>
    <span style="font-size:.82rem;font-weight:650">${c.lab} · ${formatDate(c.d)}</span>
  </button>`;
};

const valGrid = (title, items) => items.length ? `<div style="border:1px solid var(--line);border-left:4px solid var(--navy);border-radius:12px;padding:12px;margin-bottom:14px;background:var(--white);box-shadow:var(--shadow-soft)">
  <h3 style="margin:0 0 8px">${title}</h3>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,126px),1fr));gap:6px">${items.map(valChip).join("")}</div>
</div>` : "";

const telePosReg = (p) => [1, 2, 3, 4].map(pos => {
  const dt = state.telePosData?.get(`${p.id}-${pos}`);
  const days = dt ? daysSince(dt) : null;
  const col = CORES[estadoFromRecord(dt)[0]];
  const label = pos === 3 ? "T" : pos === 4 ? "VE" : String(pos);
  return `<button type="button" class="tele-pos-reg" data-u="${p.id}" data-pos="${pos}" aria-label="${escape(p.numero_operacional || "—")} · posição ${label} · ${ultimaPratica(dt,localDateKey())}" style="text-align:center;padding:4px 1px;line-height:1.3;border-radius:6px;background:${col.bg};border:1px solid ${col.bd};min-width:32px;cursor:pointer">
    <div style="font-size:.92rem;font-weight:700;color:${col.bd}">${label}</div>
    <div style="font-size:.76rem;color:var(--ink)">${diasCurtos(days)}</div>
  </button>`;
}).join("");

const telePosChips = (uid, clickable = false, registos = state.telePosData) => [1, 2, 3, 4].map(pos => {
  const dt = registos.get(`${uid}-${pos}`);
  const days = dt ? daysSince(dt) : null;
  const col = CORES[estadoFromRecord(dt)[0]];
  const label = pos === 3 ? "T" : pos === 4 ? "VE" : String(pos);
  const tag = clickable ? "button" : "div";
  const attrs = clickable ? `type="button" class="pos-reg" data-pos="${pos}"` : "";
  return `<${tag} ${attrs} style="text-align:center;padding:4px;line-height:1.3;overflow-wrap:anywhere;flex:1 1 43px;max-width:65px;border-radius:5px;background:${col.bg};border:1px solid ${col.bd};min-width:26px;cursor:${clickable ? "pointer" : "default"}">
    <div style="font-size:.84rem;font-weight:700;color:${col.bd}">${label}</div>
    <div style="font-size:.75rem;color:var(--ink)">${diasCurtos(days)}</div>
  </${tag}>`;
}).join("");
const teleCard = (p) => `<div class="tele-card" data-user="${p.id}" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;border:1px solid var(--line);border-radius:8px;padding:6px 8px;background:var(--white)">
  <div style="font-size:.8rem;font-weight:800;color:var(--navy);min-width:34px;text-align:center">${escape(p.numero_operacional || "—")}</div>
  <div style="display:flex;gap:4px;flex:1 1 184px;min-width:0;justify-content:flex-end">${telePosChips(p.id)}</div>
  <small style="flex-basis:100%;text-align:left;color:var(--muted)">${resumoRT(dadosRT(p.id))}</small>
</div>`;

export const nomeFromEmail = (email) => {
  if (!email) return "";
  const local = String(email).split("@")[0] || "";
  const parts = local.split(/[._-]+/).filter(Boolean);
  const full = parts.filter(s => s.length > 1);   // ignora iniciais do meio (ex.: "A")
  const used = full.length ? full : parts;        // se tudo for inicial, usa tudo
  return used.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(" ");
};

const posLabel = (p) => p === 3 ? "T" : p === 4 ? "VE" : String(p);
const POS_INFO = { 1: { t: "P1", d: "Posição 1 — Resgatador" }, 2: { t: "P2", d: "Posição 2 — Resgatador" }, 3: { t: "P3", d: "Posição 3 — Terra" } };
const teleBadge = (p) => {
  if (p.so_teleferico) return { t: "ST", d: "Só teleférico" };
  if (state.specialAssignments.has(String(p.id)))   return { t: "T", d: "Dispositivo de teleférico" };
  return null;
};

export const renderOverview = async (guarda=null) => {
  const box = $("ov");
  if(!guarda)box.innerHTML = skList(3, 80);
  await loadMoves();
  await Promise.all([loadPeople(), loadLatestAll(), loadSpecialAssignments()]);
  const turnos = await loadTurnos();
  
  await loadExternos();
  const teleMv = state.moves.find(m => isSpecialMove(m));
  if (teleMv) await loadTelePosData(teleMv.id);
  if(guarda&&!guarda())return null;
  if (state.overviewTurno) { renderTurnoDetail(turnos); return; }
    if (state.overviewTele) {
    const teleMove = state.moves.find(m => isSpecialMove(m));
    if (teleMove) await loadTelePosData(teleMove.id);
    if(guarda&&!guarda())return null;
    renderTelefericoDetail(turnos);
    return;
  }

  const ops = selecionar(state.people).filter(p => turnos.some(t => t.id === p.turno_id));
  const per = turnos.map(t => ({ t, m:metricsForPeople(ops.filter(p => p.turno_id === t.id)) }));
  const company = metricsForPeople(ops);
  const tele = dispositivo(state.people,state);

  box.innerHTML = `
        <div class="panel-head"><h2>Prontidão</h2><div class="legend-slot"></div></div>
    <div class="geral-indices">
      <div class="ov-company" style="gap:6px">${ringSVG(company.pct, 150, 13)}<strong style="font-size:1.05rem;font-weight:800;color:var(--navy)">Companhia</strong><small>${elegiveis(company)}</small></div>
      <button id="ovTele" type="button" style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;background:none;border:none;padding:0">${ringSVG(tele.pct, 92, 9)}<strong style="font-size:.9rem;font-weight:800;color:var(--navy)">Teleférico</strong><small>${elegiveis(tele)}</small></button>
    </div>
    <div class="ov-grid">
      ${per.map(x => `
      <button type="button" class="turno-card" data-t="${x.t.id}" aria-label="Abrir ${escape(x.t.nome)} · ${percentagem(x.m.pct)}" style="cursor:pointer;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--white);box-shadow:var(--shadow-soft);display:flex;flex-direction:column;align-items:center;gap:6px">
        ${ringWithBadge(x.m.pct, 76, 8, x.t.nome)}<small>${elegiveis(x.m)}</small>
      </button>`).join("")}
    </div>
    ${avisoResumo(state.people)}<div id="planoCompanhia"></div>`;
    painelInstrucao("planoCompanhia",ops,{turnos});
    applyLegend();
};

applyLegend();

const renderTelefericoDetail = (turnos) => {
  const teleMove = state.moves.find(m => isSpecialMove(m));
  if (!teleMove) { $("ov").innerHTML = `<button id="ovBack" class="secondary">← Voltar</button><p>Manobra de teleférico não encontrada.</p>`; return; }
  const assigned = state.people.filter(p => p.ativo && aplicavel(p,teleMove));
  const perTurno = turnos.map(t => {
    const list = assigned.filter(p => interno(p) && p.turno_id === t.id);
    return { t, list, m:metricsForPeople(list,[teleMove]) };
  });
  const personCard = (p, ext = false) => `<div style="border:1px solid var(--line);border-radius:8px;padding:6px 4px;background:var(--white);display:flex;flex-direction:column;align-items:center;gap:4px">
    <button type="button" class="tele-chip" data-u="${escape(p.id)}" aria-label="Abrir ficha ${escape(p.numero_operacional || "—")}">${escape(p.numero_operacional || "—")} ›</button>
    ${ext ? `<div style="font-size:.78rem;font-weight:700;color:var(--blue);line-height:1.2">${escape(extTag(p))}</div>` : ""}
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:3px;width:100%">${telePosReg(p)}</div><small>${percentagem(dadosRT(p.id).valor)}</small>
  </div>`;
  const extList = assigned.filter(p => p.role === "externo");
  const rtVal = assigned.filter(p => segue(p,"rt") && p.curso_rt).map(p => ({ p, lab: "RT", d: p.curso_rt }));
  rtVal.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  $("ov").innerHTML = `<div class="tele-topo">
      <button id="ovBack" class="secondary" type="button">← Visão geral</button>
      <h2 style="margin:0;position:absolute;left:50%;transform:translateX(-50%);color:var(--navy);font-size:1.3rem;white-space:nowrap">Teleférico</h2>
    </div>
    <p class="ef-dispositivo-txt">Dispositivo completo · ${percentagem(dispositivo(assigned,state).valor)} · ${assigned.length} elementos<br>As médias por turno incluem apenas a CID.</p>
    <div id="planoTele"></div>
    <div style="display:grid;gap:12px">
      ${perTurno.map(x => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--white);box-shadow:var(--shadow-soft)">
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,122px),1fr));gap:6px">
          <div style="display:flex;align-items:center;justify-content:center;min-height:64px">${ringWithBadge(x.m.pct, 56, 6, x.t.nome)}</div>
          ${x.list.map(p => personCard(p)).join("")}<small style="grid-column:1/-1">${elegiveis(x.m)}</small>
        </div>
      </div>`).join("")}
      ${extList.length ? `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--white);box-shadow:var(--shadow-soft)">
        <h3 style="margin:0 0 10px;font-size:1rem;font-weight:800;color:var(--navy)">Externos · incluídos no dispositivo</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,122px),1fr));gap:6px">${extList.map(p => personCard(p, true)).join("")}</div>
      </div>` : ""}
    </div>
    ${valGrid("Validade do RT (16 mais antigos)", rtVal.slice(0, 16))}`;
  painelInstrucao("planoTele",assigned,{soTele:true,turnos});
};

applyLegend();

const renderTurnoDetail = (turnos) => {
  const t = turnos.find(x => x.id === state.overviewTurno);
  if (!t) { state.overviewTurno=null; throw new Error("Turno indisponível."); }
  const people = state.people.filter(p => interno(p) && p.turno_id === t.id);
  const tm = metricsForPeople(people);

  const cards = cartoesManobras(people);
  $("ov").innerHTML = `
    <button id="ovBack" class="secondary" type="button">← Visão geral</button>
    <div style="display:flex;align-items:center;gap:14px;margin:14px 0 18px;flex-wrap:wrap">
      ${ringWithBadge(tm.pct, 110, 11, t?.nome || "Turno")}
      <div style="display:flex;flex-direction:column;gap:4px">
        <strong style="color:var(--navy);font-size:1.2rem;font-weight:800">${escape(t?.nome || "Turno")}</strong>
        <small style="color:var(--muted);font-size:.85rem">${elegiveis(tm)}</small>
        <div style="display:flex;gap:10px;font-size:.78rem;font-weight:700;color:var(--muted)">
          <span style="display:inline-flex;gap:4px;align-items:center"><i class="dot dg"></i>${tm.g}</span>
          <span style="display:inline-flex;gap:4px;align-items:center"><i class="dot dy"></i>${tm.y}</span>
          <span style="display:inline-flex;gap:4px;align-items:center"><i class="dot dr"></i>${tm.r}</span>
          <span style="display:inline-flex;gap:4px;align-items:center"><i class="dot dk"></i>${tm.k}</span>
        </div>
      </div>
    </div>
    <div id="planoTurno"></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:10px">${cards}</div>`;
  painelInstrucao("planoTurno",people,{turno:t.id,turnos});
};

// Usa o histórico de perfis e manobras exclusivamente na área do Chefe das Cordas.
const carregarHistorico = async (turnos, referencia) => {
  if (!isCordas()) throw new Error("Sem acesso.");
  const sessao = state.user;
  const [alteracoes, catalogo] = await Promise.all([
    fetchAllPages((lo,hi) => db.from("auditoria")
      .select("id,tabela,operacao,registo_id,dados_antigos,dados_novos,criado_em",{count:"exact"})
      .in("tabela",["profiles","manobras","turnos"]).order("id").range(lo,hi)),
    fetchAllPages((lo,hi) => db.from("manobras")
      .select("id,nome,ativo,especial",{count:"exact"}).order("id").range(lo,hi))
  ]);
  if (alteracoes.error || catalogo.error || state.user !== sessao) throw new Error("Histórico indisponível.");
  return historico({ people:state.people, moves:catalogo.data, turnos, eventos:alteracoes.data, referencia });
};

let pedidoAudit=0, pedidoReport=0;
let auditPage=1, auditMode="manobras", auditData=null, datasAuditEditadas=false, auditEmCurso=false;
const AUDIT_PAGE=25;
const monthStr=()=>hoje().slice(0,7);
const icRA=d=>`<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const opcoes=(lista,legenda)=>`<option value="">${legenda}</option>`+lista.map(([id,nome])=>`<option value="${escape(id)}">${escape(nome)}</option>`).join("");
const tipoAudit=()=>auditMode==="manobras"
  ? opcoes([["late","Registados depois"],["estimado","Identificação estimada"]],"Todos")
  : opcoes([["INSERT","Criações"],["UPDATE","Alterações"],["DELETE","Eliminações"],["reativar","Por reativar"],
    ["profiles","Fichas"],["manobras","Manobras"],["registos","Treinos"],["turnos","Turnos"],["operacional_manobra","Atribuições"],
    ["cursos","Cursos"],["teleferico_externos","Externos"]],"Todos");

const baseAuditoria=()=>`<header class="ra-topo"><h2 id="rpTitulo" tabindex="-1">Relatórios</h2>
  <button type="button" class="ra-link" data-ra-ir="auTitulo">Auditoria ↓</button></header>
  <section class="surface ra-rel" aria-labelledby="rpNome">
    <div class="ra-titulo">${icRA("M4 20V4h10l6 6v10H4Z M14 4v6h6 M8 16v-2m4 2v-5m4 5v-2")}<div>
      <h3 id="rpNome">Relatório de prontidão</h3><small>Atividade, evolução, manobras e validade dos cursos</small></div></div>
    <div class="ra-periodo">
      <label>Período<select id="rpMode"><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label>
      <label id="rpMesLabel">Mês<input type="month" id="rpMonth" min="2000-01" max="${monthStr()}" value="${monthStr()}"></label>
      <label id="rpAnoLabel" class="hide">Ano<input type="number" id="rpYear" min="2000" max="${hoje().slice(0,4)}" value="${hoje().slice(0,4)}"></label>
      <label>Âmbito<select id="rpTurno"><option value="">Companhia</option></select></label>
      <button id="rpGen" class="primary" type="button">Gerar relatório</button>
    </div>
    <div id="rpAcoes" class="ra-acoes hide">
      <button id="rpPrint" class="secondary" type="button">Imprimir / PDF</button>
      <button id="rpAudit" class="ra-link" type="button">Ver período na auditoria ↓</button>
    </div></section>
  <div id="rpOut" aria-live="polite"></div>
  <header class="ra-topo"><h2 id="auTitulo" tabindex="-1">Auditoria</h2>
    <button class="ra-link" type="button" data-ra-ir="rpTitulo">Relatórios ↑</button></header>
  <section class="surface ra-audit" aria-labelledby="auTitulo">
    <div class="ra-datas">
      <label>Início<input type="date" id="auFrom" value="${monthStr()}-01" max="${hoje()}"></label>
      <label>Fim<input type="date" id="auTo" value="${hoje()}" max="${hoje()}"></label>
      <button id="auFilter" class="secondary" type="button">Aplicar datas</button>
      <button id="auCsv" class="secondary" type="button" disabled>${icRA("M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5")} CSV</button>
    </div>
    <p id="auMsg" role="status"></p>
    <div id="auPainel" class="hide">
      <div id="auMode" class="ra-vistas" role="group" aria-label="Tipo de auditoria">
        <button type="button" data-auditar="manobras" aria-pressed="true">Treinos <span></span></button>
        <button type="button" data-auditar="alteracoes" aria-pressed="false">Alterações <span></span></button>
      </div>
      <details class="ra-refinar" id="auRefinar">
        <summary>${icRA("M3 5h18l-7 8v5l-4 2v-7Z")}<b>Filtrar resultados</b><span id="auAtivos"></span></summary>
        <div class="ra-filtros">
        <label>Turno<select id="auTurno"></select></label>
        <label>N.º operacional<input id="auNum" inputmode="numeric" placeholder="Todos" maxlength="12" type="search"></label>
        <label id="auMoveLabel">Manobra<select id="auMove"></select></label>
        <label>Autor<input type="search" id="auPor" placeholder="Todos" maxlength="65"></label>
        <label>Mostrar<select id="auTipo">${tipoAudit()}</select></label>
        <button id="auLimpar" class="ra-link" type="button">Limpar filtros</button>
      </div></details>
      <div id="auResultados"></div>
    </div>
  </section>`;
export const invalidaRelatorio=()=>{
  pedidoReport++;
  $("rpOut")?.replaceChildren();
  $("rpAcoes")?.classList.add("hide");
  $("printArea")?.replaceChildren();
};
export const limparRelatorios=()=>{
  invalidaRelatorio();
  pedidoAudit++;
  auditPage=1; auditMode="manobras"; auditData=null;datasAuditEditadas=false;auditEmCurso=false;
};

const filtrosLocais=()=>({turno:$("auTurno").value,num:$("auNum").value,por:$("auPor").value,
  tipo:$("auTipo").value,move:auditMode==="manobras"?$("auMove").value:""});
const atuaisAudit=()=>filtrarAuditoria(auditData[auditMode],filtrosLocais());
const entradaAudit=r=>{
  const treino=auditMode==="manobras";
  const quando=treino?(r.reg?formatDate(r.reg)+(r.hora?" · "+r.hora:""):"Sem data"):r.hora;
  const pessoa=[r.num==="—"?"":"N.º "+r.num,r.turno].filter(Boolean).join(" · ")||"—";
  const rotulo=treino?`${r.desc} · ${pessoa} · ${formatDate(r.data)}`:"";
  return `<li class="ra-entrada">
    <div class="ra-quando"><b>${formatDate(r.data)}</b><small>${treino?"Registo · ":""}${quando}</small>
      ${r.late?'<span class="ra-atraso">Registado depois</span>':""}</div>
    <div class="ra-oque"><strong>${escape(r.desc)}</strong>
      ${r.detalhes?.length?`<ul>${r.detalhes.map(d=>`<li>${escape(d)}</li>`).join("")}</ul>`:""}</div>
    <div class="ra-quem"><b>${escape(pessoa)}${r.estimado?" *":""}</b><small>Por ${escape(r.por)}</small></div>
    ${r.delId!=null?`<button class="secondary audit-del" data-i="${escape(r.delId)}" data-desc="${escape(rotulo)}" type="button" aria-label="Eliminar registo · ${escape(rotulo)}" title="Eliminar registo">${icRA("M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 10v7m4-7v7")}</button>`:""}
    ${r.reatId!=null?`<button class="secondary audit-reat" data-u="${escape(r.reatId)}" type="button">Reativar</button>`:""}
  </li>`;
};
const renderAuditTable=()=>{
  if (!auditData || !isCordas()) return;
  const treino=auditMode==="manobras",rows=atuaisAudit();
  const paginas=Math.max(1,Math.ceil(rows.length/AUDIT_PAGE));
  auditPage=Math.min(Math.max(1,auditPage),paginas);
  const start=(auditPage-1)*AUDIT_PAGE;
  const metrica=(valor,legenda)=>`<div><b>${valor}</b><span>${legenda}</span></div>`;
  const filtros=filtrosLocais();
  const marcas=[filtros.turno&&$("auTurno").selectedOptions[0].textContent,filtros.num.trim()&&"N.º "+filtros.num,
    filtros.move&&$("auMove").selectedOptions[0].textContent,filtros.por.trim()&&"Por "+filtros.por,
    filtros.tipo&&$("auTipo").selectedOptions[0].textContent].filter(Boolean);
  $("auAtivos").textContent=marcas.join(" · ");
  $("auCsv").disabled=!rows.length;
  $("auResultados").innerHTML=`<div class="ra-contagens" role="status">
    ${metrica(rows.length,treino?"Registos":"Eventos")}
    ${treino?metrica(new Set(rows.map(r=>r.uid)).size,"Participantes")+metrica(new Set(rows.map(r=>r.data)).size,"Dias de treino")+metrica(rows.filter(r=>r.late).length,"Registados depois"):
        metrica(rows.filter(r=>r.op==="INSERT").length,"Criações")+metrica(rows.filter(r=>r.op==="UPDATE").length,"Alterações")+metrica(rows.filter(r=>r.op==="DELETE").length,"Eliminações")}</div>
    <p class="ra-explica">${formatDate($("auFrom").value)} a ${formatDate($("auTo").value)} · ${treino?"Por data de treino, incluindo externos.":"Por data e hora da ação em Lisboa."}${rows.some(r=>r.estimado)?" * Identificação estimada.":""}</p>
    ${rows.length?`<ul class="ra-entradas">${rows.slice(start,start+AUDIT_PAGE).map(entradaAudit).join("")}</ul>`:'<p class="empty">Sem resultados para estas datas e filtros.</p>'}
    ${paginas>1?`<div class="ra-paginas">
      <button id="auPrev" class="secondary" type="button" ${auditPage===1?"disabled":""}>Anterior</button>
      <span>${auditPage} / ${paginas}</span>
      <button id="auNext" class="secondary" type="button" ${auditPage===paginas?"disabled":""}>Seguinte</button></div>`:""}`;
};

export function setAuditMode(mode,manterPagina=false) {
  if(!auditData || !["manobras","alteracoes"].includes(mode)) return;
  if (mode!==auditMode) {
    auditMode=mode;
    $("auTipo").innerHTML=tipoAudit();
  }
  $("auMoveLabel").classList.toggle("hide",mode!=="manobras");
  for (const b of $("auMode").querySelectorAll("button")) {
    b.setAttribute("aria-pressed",String(b.dataset.auditar===mode));
    b.querySelector("span").textContent=auditData[b.dataset.auditar].length;
  }
  if(!manterPagina)auditPage=1;
  renderAuditTable();
}
export const auditPager=delta=>{
  auditPage=delta?auditPage+delta:1;
  renderAuditTable();
  if (delta) {
    const origem=$("auResultados").querySelector("li");
    if (origem) { origem.tabIndex=-1; origem.focus({preventScroll:true}); origem.scrollIntoView({block:"start"}); }
  }
};
export const resetAuditFilters=()=>{
  for(const id of ["auTurno","auNum","auMove","auPor","auTipo"]) $(id).value="";
  auditPager(0);
};
export const editarDatasAudit=()=>{
  pedidoAudit++;datasAuditEditadas=true;auditEmCurso=false;
  auditData=null;
  $("auPainel").classList.add("hide");
  $("auCsv").disabled=true;
  $("auMsg").textContent=validarIntervalo($("auFrom").value,$("auTo").value)||"Aplica as datas para atualizar os resultados.";
};
export async function applyAuditFilters(aposEscrita=false,silencioso=false) {
  if (!isCordas()||!$("auFrom")) return false;
  if(silencioso&&(datasAuditEditadas||auditEmCurso))return true; // Não aplicar datas que o utilizador ainda está a escolher.
  if (aposEscrita) invalidaRelatorio();
  const from=$("auFrom").value,to=$("auTo").value,user=state.user;
  if(!silencioso)editarDatasAudit();else pedidoAudit++;
  datasAuditEditadas=false;
  const pedido=pedidoAudit;
  if (validarIntervalo(from,to)) return false;
  auditEmCurso=true;
  if(!silencioso)$("auMsg").textContent="A consultar a auditoria…";
  const valido=()=>user===state.user && isCordas() && pedido===pedidoAudit;
  try {
    const [turnos,,treinos,eventos]=await Promise.all([loadTurnos(),loadPeople(),
      fetchAllPages((lo,hi)=>db.from("registos")
        .select("id,realizado_em,user_id,manobra_id,criado_em,criado_por,posicao",{count:"exact"})
        .gte("realizado_em",from).lte("realizado_em",to).order("realizado_em",{ascending:false}).order("id").range(lo,hi)),
      fetchAllPages((lo,hi)=>db.from("auditoria")
        .select("id,tabela,operacao,registo_id,dados_antigos,dados_novos,criado_em,user_id,user_numero",{count:"exact"})
        .gte("criado_em",inicioLisboa(from)).lt("criado_em",inicioLisboa(nextDateKey(to)))
        .order("criado_em",{ascending:false}).order("id").range(lo,hi))]);
    if(!valido()) return silencioso?null:false;
    if(treinos.error||eventos.error) throw new Error("Auditoria indisponível.");
    const hist=await carregarHistorico(turnos,hoje());
    if(!valido()) return silencioso?null:false;
    auditData=prepararAuditoria(hist,treinos.data,eventos.data,state.people);
    const moves=new Map(auditData.manobras.map(r=>[r.move,r.nome]));
    const preencher=(id,lista,label)=>{
      const el=$(id),valor=el.value;
      el.innerHTML=opcoes(lista,label);
      if ([...el.options].some(o=>o.value===valor)) el.value=valor;
    };
    const ts=turnos.map(t=>[t.id,t.nome]);
    preencher("auTurno",ts,"Todos");
    if ($("rpTurno").options.length===1) preencher("rpTurno",ts,"Companhia");
    preencher("auMove",[...moves].sort((a,b)=>a[1].localeCompare(b[1],"pt")),"Todas");
    $("auPainel").classList.remove("hide");
    $("auMsg").textContent="";
    setAuditMode(auditMode,silencioso);
    return true;
  } catch {
    if (valido()) {
      auditData=null;
      $("auPainel").classList.add("hide");
      $("auCsv").disabled=true;
      $("auMsg").textContent="Auditoria indisponível. Tenta novamente em Aplicar datas.";
    }
    return valido()?false:(silencioso?null:false);
  } finally {if(pedido===pedidoAudit)auditEmCurso=false;}
}

export const exportCordasAuditCSV=()=>{
  if (!isCordas()||!auditData) return;
  const linhas=atuaisAudit();
  if (!linhas.length) return;
  const url=URL.createObjectURL(new Blob([csvAuditoria(linhas)],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;
  a.download=`auditoria_${auditMode}_${$("auFrom").value}_${$("auTo").value}.csv`;
  a.click(); setTimeout(()=>URL.revokeObjectURL(url),30000);
};
export const renderCordasAuditoria=async()=>{
  if (!state.user||!isCordas()) return false;
  limparRelatorios();
  $("au").innerHTML=baseAuditoria()+`
    <h2 style="margin-top:26px">Backup</h2>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button id="bkExport" class="primary" type="button">📦 Exportar backup (JSON)</button>
      <button id="bkExportSql" class="primary" type="button">🗄️ Exportar backup (SQL p/ restore)</button>
    </div>
    <p class="muted" style="margin-top:6px">Cópia das oito tabelas da aplicação. Guarda-a em local seguro. O restauro SQL requer uma base vazia com o mesmo esquema e as identidades de autenticação já repostas.</p>`;
  $("auRefinar").open=matchMedia("(min-width:961px)").matches;
  return applyAuditFilters();
};

const exportBackup = async (sql) => {
  if (!isCordas()) return;
  const ok = await openPasswordConfirm("Exportar cópia", "Inclui dados pessoais e de instrução. Guarda o ficheiro num local protegido.", "Exportar");
  if (!ok) return;
  const buttons = [$("bkExport"), $("bkExportSql")].filter(Boolean);
  buttons.forEach(b => b.disabled = true);
  try {
    const user = state.user;
    const { data, error } = await db.rpc("cid_backup");
    if (error || !isCordas() || state.user !== user) throw new Error("Não foi possível obter a cópia completa.");
    const bk = verificarCopia(data);
    const text = sql ? sqlRestauro(bk) : JSON.stringify(bk, null, 2);
    const url = URL.createObjectURL(new Blob([text], {type:sql ? "text/plain" : "application/json"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = "backup_cid_" + localDateKey() + (sql ? ".sql" : ".json");
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast("Cópia preparada. Contagens verificadas nas oito tabelas.", "ok");
  } catch(e) { toast("Não foi possível exportar. " + e.message,"err",6500); }
  finally { buttons.forEach(b => b.disabled = false); }
};
export const exportBackupJSON = () => exportBackup(false);
document.addEventListener("click", e => {
  if (e.target.closest("#bkExportSql")) exportBackup(true);
});

export function printReport() {
  const out=$("rpOut"),area=$("printArea");
  if (!isCordas()||!out?.querySelector(".relatorio")) return;
  area.innerHTML=out.innerHTML;
  window.print();
  // Os navegadores móveis podem devolver o controlo antes do fim da pré-visualização.
}
window.addEventListener("afterprint",()=>$("printArea")?.replaceChildren());

export async function buildCommandReport(mode,month,year,turno="") {
  if (!isCordas()) return;
  const pedido=++pedidoReport, sessao=state.user, ref=hoje();
  const intervalo=periodo(mode,month,year,ref);
  const [turnos]=await Promise.all([loadTurnos(),loadPeople()]);
  if (!isCordas()||sessao!==state.user||pedido!==pedidoReport) return;
  const [hist,treinos]=await Promise.all([carregarHistorico(turnos,ref),fetchAllRegistos(intervalo.fim)]);
  if (!isCordas()||sessao!==state.user||pedido!==pedidoReport) return;
  const r=relatorio(hist,treinos,intervalo,turno);
  const nome=turno?(r.per[0]?.t.nome||turnos.find(t=>String(t.id)===turno)?.nome||"Turno"):"";
  const chefe=state.profile.nome||state.profile.numero_operacional||"Chefe das Cordas";
  return apresentarRelatorio(r,intervalo,ref,chefe,nome);
}

const fetchAllRegistos = async fim => {
  const { data,error } = await fetchAllPages((lo,hi) => db.from("registos")
    .select("user_id,manobra_id,realizado_em,posicao", { count:"exact" })
    .lte("realizado_em",fim).order("id").range(lo,hi));
  if (error) throw error;
  return data;
};

// Os dois resumos são locais. Só consultar o histórico ao abrir Frequências ou Evolução.
function painelInstrucao(id,pessoas,{meu=false,ficha=false,soTele=false,turno=null,turnos=[],estado=state,ref=hoje()}={}) {
  const node = $(id);
  const sessao = state.user;
  if (!node || !sessao) return;
  const comando = isCordas();
  const gestao = isChefeTurno() || !!state.profile?.gestor;
  const autorizado = meu || comando || gestao;
  const manobras = soTele ? state.moves.filter(isSpecialMove) : state.moves;
  const ids = pessoas.map(p=>p.id);
  const meus = meu ? state.myRows.map(r=>({...r,user_id:state.profile.id})) : [];
  const confirmar = () => {
    if (sessao !== state.user || !node.isConnected || (comando && !isCordas()) ||
        (!meu && !comando && !isChefeTurno() && !state.profile?.gestor))
      throw new Error("Dados indisponíveis.");
  };
  const ler = async apenasRT => {
    confirmar();
    if (meu) return meus;
    if (!autorizado || !ids.length) return [];
    const tele = manobras.find(isSpecialMove);
    if (apenasRT && !tele) return [];
    const { data,error } = await fetchAllPages((lo,hi) => {
      confirmar();
      let q = db.from("registos").select("user_id,manobra_id,realizado_em,posicao",{count:"exact"})
        .lte("realizado_em",ref);
      if (!comando || ficha || turno != null) q = q.in("user_id",ids);
      if (apenasRT) q = q.eq("manobra_id",tele.id).gte("realizado_em",inicioJanela(ref));
      return q.order("id").range(lo,hi);
    });
    confirmar();
    if (error) throw error;
    return data;
  };
  const obterEvolucao = async () => {
    confirmar();
    if (!comando) return {rows:await ler(false)};
    // Reconstruir cada mês com quem integrava o turno nesse dia.
    const [hist,rows] = await Promise.all([carregarHistorico(turnos,ref),
      ficha ? ler(false) : fetchAllRegistos(ref)]);
    confirmar();
    return {hist,rows};
  };
  const obterFrequencias = async () => {
    const rows = await ler(true);
    return grupo => frequencias(grupo,manobras,rows,ref,soTele);
  };
  const titulo = meu ? "A minha instrução" : soTele ? "Prática por posição" :
    ficha ? "Instrução individual" : "Planeamento da instrução";
  montarPainel(node,{titulo,pessoas,estado,ref,manobras,turno,soTele,individual:meu||ficha,
    cursosVisiveis:!soTele && (comando || meu), comAuditoria:comando,
    obterEvolucao:autorizado && !soTele ? obterEvolucao : null,
    obterFrequencias:autorizado ? obterFrequencias : null
  });
}

export const loadTelePosData = async () => {
  await loadLatestAll();
  return state.telePosData;
};

export const renderCordasTurnos = async (guarda=null) => {
  state.fichaUser = null;
  const box = $("tu");
  if(!guarda)box.innerHTML = skList(3, 60);
  await Promise.all([loadPeople(), loadMoves(), loadLatestAll(), loadSpecialAssignments()]);
  const turnos = await loadTurnos();
  await loadExternos();

  if(guarda&&!guarda())return null;
  if(state.fichaUser!=null||!isCordas()||!panelVisible("tu"))return;
  montarEfetivo(box,turnos,{usuario:state.user,metricas:metricsForPeople,anel:ringSVG,
    confirmar:confirmarRotina,curso:openCursoHist,atualizar:renderCordasTurnos,toast});
};

const modalCursos=criarModalCursos({
  confirmar:confirmarRotina,
  confirmarEliminacao:(...args)=>openPasswordConfirm(...args),
  overflow:()=>updateModalOverflow(),
  atualizar:async()=>{
    if(panelVisible("tu")&&state.fichaUser) await renderOperacionalFicha(state.fichaUser);
    else if(panelVisible("tu")) await renderCordasTurnos();
    else if(panelVisible("ov")) await renderOverview();
  }
});
export const openCursoHist=modalCursos.abrir;

export const renderOperacionalFicha = async (uid,guarda=null) => {
state.fichaUser = uid;
const box = $("tu");
if(!guarda)box.innerHTML = skList(3, 60);
await Promise.all([loadPeople(), loadMoves(), loadLatestAll(), loadSpecialAssignments()]);
const turnos = await loadTurnos();
await loadExternos();
const p = state.people.find(x => String(x.id) === String(uid));
if(guarda&&!guarda())return null;
if (!p) return renderCordasTurnos();
const teleMove = state.moves.find(m => isSpecialMove(m));
if (teleMove) await loadTelePosData(teleMove.id);
if(guarda&&!guarda())return null;
if (state.fichaUser!==uid || !isCordas()) return;
const nome = p.nome || nomeFromEmail(p.email) || "";
const moves = state.moves.filter(m => !isSpecialMove(m) && emCordas(p));
const rows = moves.map(m => {
  const dt = state.latestAll.get(pairKey(p.id, m.id));
  const [s, dot] = estadoFromRecord(dt);
  const days = daysForRecord(dt);
  const label = !dt || isFutureRecord(dt) ? "—" : diasCurtos(days);
  return `<article class="mini status-${s}"><strong>${escape(m.nome)}</strong><span><i class="dot ${dot}"></i>${label}</span></article>`;
}).join("");
const isExterno = p.role === "externo";
const extAtivo = isExterno && !p.turno_id;
const isTelef = !!teleMove && state.specialAssignments.has(String(p.id));
const rt = dadosRT(p.id);
const teleCol = CORES[rt.cor];
const soTelef = !emCordas(p);
const mi = 'class="secondary" type="button" style="min-height:44px;padding:8px 12px;width:100%;text-align:left;justify-content:flex-start;font-size:.87rem;font-weight:700"';
box.innerHTML = `
<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
  <button id="fichaBack" class="secondary" type="button">← Efetivo</button>
  <div style="position:relative">
    <button id="fichaMenuBtn" class="secondary" type="button" aria-label="Ações" title="Ações" style="width:44px;height:44px;min-width:44px;min-height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center">${MENU}</button>
    <div id="fichaMenu" class="hide" style="position:absolute;right:0;top:calc(100% + 6px);z-index:1100;min-width:200px;background:var(--white);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow-soft);padding:6px;display:flex;flex-direction:column;gap:4px">
      <button id="fichaCompanhia" ${mi}>Trocar de companhia</button>
      ${isExterno?`<button id="fichaOrigem" ${mi}>Turno de origem</button>`:`<button id="fichaTurno" ${mi}>Trocar de turno</button>`}
      <button id="fichaNum" ${mi}>Alterar número</button>
      ${isCordas() && p.role==="operacional"?`<button id="fichaChief" ${mi}>★ Chefe de turno</button>`:""}
      <button id="fichaDesat" class="secondary mi-danger" type="button" style="min-height:44px;padding:8px 12px;width:100%;justify-content:flex-start;font-size:.82rem;font-weight:700">Desativar</button>
    </div>
  </div>
</div>
${resumoFicha(p,metricsForPeople,ringSVG)}
<details class="ficha-acesso">
  <summary><strong>Matrícula ${escape(p.matricula)}</strong><span>${isExterno?"Acesso suspenso":p.auth_id?"Conta associada":"Sem conta"}</span></summary>
  <div class="ficha-vinculo">
    ${p.auth_id ? `<p>Conta associada <strong>${escape(p.email)}</strong></p>` : ""}
    ${isExterno ? `<p>Os externos ficam sem acesso à app. A ficha mantém os treinos e cursos.</p>` : `
      <div class="field"><label>${p.auth_id?"Novo e-mail de acesso":"E-mail de acesso"}<input id="emailAcesso" type="email" autocomplete="off" placeholder="nome.sobrenome@cm-lisboa.pt"></label></div>
      <button id="ligarConta" class="primary" type="button">${p.auth_id?"Substituir conta":"Associar conta"}</button>
      ${p.auth_id ? '<button id="fichaLink" type="button" class="secondary">Reenviar link</button>' : ""}
    `}
    ${p.auth_id ? '<button id="retirarConta" class="secondary mi-danger" type="button">Retirar acesso</button>' : ""}
    <small>O histórico permanece na ficha, mesmo sem conta.</small>
    <div id="msgAcesso" class="msg" role="alert"></div>
  </div>
</details>
<details class="surface ef-ano" id="efTreinos"><summary>Histórico de treinos</summary><div></div></details>
<div id="planoFicha"></div>
${extAtivo || soTelef ? "" : `<h3>Resgate com cordas · ${percentagem(metricsForPeople([p],moves).valor)}</h3>
<div class="my-status">${rows || '<p class="empty">Sem manobras.</p>'}</div>`}
${isTelef ? `
  <div style="margin-top:10px;border:1px solid ${teleCol.bd};border-left:4px solid ${teleCol.bd};border-radius:8px;background:${teleCol.bg};padding:8px">
    <strong style="display:block;color:${teleCol.bd};font-size:.8rem;margin-bottom:6px">Resgate em Teleférico · ${resumoRT(rt)}</strong>
    <div style="display:flex;gap:6px;justify-content:center">${telePosChips(p.id, false)}</div>
  </div>
` : ""}
<div id="tum" class="msg" role="alert"></div>`;
ligarFicha(p,{confirmar:confirmarRotina,atualizar:renderOperacionalFicha,toast});
if (interno(p)) painelInstrucao("planoFicha",[p],{ficha:true,turnos});
};

const cartoesManobras = (people, equipa=false) => {
  const ref = localDateKey();
  const cartoes = state.moves.map(m => {
    const special = isSpecialMove(m);
    const elementos = people.filter(p => aplicavel(p,m)).map(p => {
      const r = resultado(p,m,state,ref);
      return { p, ...r, numero:p.numero_operacional || p.nome || "—" };
    });
    elementos.sort((a,b) => statusOrder(a.cor)-statusOrder(b.cor) ||
      String(a.numero).localeCompare(String(b.numero),"pt",{numeric:true}));
    const valor = media(elementos.map(x => x.valor));
    const detalhe = elementos.map(x => {
      if (special) return teleCard(x.p);
      if (equipa) return `<div class="op-pratica"><span><i class="dot d${x.cor}" role="img" aria-label="${estadosPratica[x.cor]}"></i><b>${escape(x.numero)}</b></span>
        <small>${ultimaPratica(x.data,ref)}</small></div>`;
      return `<div class="op-chip status-${x.cor}"><i class="dot d${x.cor}"></i><span>${escape(x.numero)}</span>
       <small>${diasCurtos(x.data ? daysSince(x.data,ref) : null)}</small></div>`;
    }).join("");
    const contador = elementos.length ? (equipa ? "" : percentagem(valor) + " · ") + elementos.length +
      (elementos.length === 1 ? " elegível" : " elegíveis") : "Sem elegíveis";
    const grelha = special ? 'style="grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))"' : "";
    const resumo = equipa ? `<span class="op-valor">${percentagem(valor)}${barraProntidao(valor)}</span><i aria-hidden="true" class="op-seta"></i>` : '<span class="arrow">⌄</span>';
    const html = `<article data-equipa-id="${escape(m.id)}" class="team-card status-${corIndice(valor)}${special ? " team-card-tall" : ""}"${special ? ' style="grid-column:1/-1"' : ""}>
      <button class="team-toggle" type="button" aria-expanded="false">
        <span class="team-text"><span class="team-name">${escape(m.nome)}</span><small>${contador}</small></span>
        ${resumo}
      </button>
      <div class="details" aria-hidden="true"><div class="details-inner"><div class="op-grid" ${grelha}>${detalhe || '<p class="empty">Sem elegíveis.</p>'}</div></div></div></article>`;
    return { html, special, valor, nome:m.nome };
  }).sort((a,b) => (a.valor ?? 101)-(b.valor ?? 101) || byName(a,b));
  return porArea(cartoes,x=>x.html,x=>x.special,equipa);
};

export function abrirManobra(card,aberta) {
  card.classList.toggle("open",aberta);
  card.querySelector(".team-toggle").setAttribute("aria-expanded",String(aberta));
  card.querySelector(".details").setAttribute("aria-hidden",String(!aberta));
}

export const renderTeam = async (guarda=null) => {
  const token = ++tokens.team;
  const atualizar = state.movesDirty || state.peopleDirty || state.allDirty || !state.allLoaded;
  if (atualizar && !guarda) {
    $("planoEquipa").replaceChildren();
    $("teams").innerHTML = skTeam();
    resumoProntidao(false,null);
    $("teamReadiness").textContent = "A atualizar…";
  }
  try {
    if (atualizar) await Promise.all([loadMoves(),loadPeople(),loadLatestAll()]);
    if (token !== tokens.team) return;
    if(guarda&&!guarda())return null;
    const ativos = new Set(selecionar(state.people).map(p=>String(p.id)));
    for (const id of state.selectedTeamUsers) if (!ativos.has(id)) state.selectedTeamUsers.delete(id);
    const people = selecionar(state.people,state.selectedTeamUsers);
    const abertos = new Set([...$("teams").querySelectorAll(".team-card.open")].map(x=>x.dataset.equipaId));
    const emFoco = document.activeElement?.dataset.u;
    renderTeamUserFilter();
    if (emFoco) [...$("teamUserFilter").querySelectorAll("input")].find(x=>x.dataset.u===emFoco)?.focus({preventScroll:true});
    $("teams").innerHTML = cartoesManobras(people,true) || '<p class="empty">Sem manobras.</p>';
    for (const card of $("teams").querySelectorAll(".team-card")) {
      if (abertos.has(card.dataset.equipaId)) abrirManobra(card,true);
    }
    resumoProntidao(false,people,state,localDateKey());
    painelInstrucao("planoEquipa",people);
  } catch {
    if (token !== tokens.team) return;
    if(guarda&&!guarda())return null;
    $("planoEquipa").replaceChildren();
    $("teams").innerHTML = repetir("team","Não foi possível carregar a equipa.");
    $("teamUserFilter").replaceChildren();
    $("teamSelection").textContent = "Indisponível";
    $("clearTeamFilter").classList.add("hide");
    resumoProntidao(false,null);
    $("teamReadiness").textContent = "Dados indisponíveis.";
    return false;
  }
  return true;
};

export const refreshManageData = async () => {
  await loadMoves();
  await Promise.all([loadPeople(), loadLatestAll(), loadSpecialAssignments()]);
  const teleMove = state.moves.find(m => isSpecialMove(m));
  if (teleMove) await loadTelePosData(teleMove.id);
};

export function mostrarGestao(area) {
  for (const btn of $("manage").querySelectorAll("[data-gestao]")) {
    const ativa = area === btn.dataset.gestao;
    btn.setAttribute("aria-pressed", String(ativa));
    $(btn.dataset.gestao).classList.toggle("hide", !ativa);
  }
}

export const initManage = () => refreshManage(true);
export const refreshManage = async (inicio=false,guarda=null) => {
  if (!isChief() && !state.profile?.gestor) return false;
  const sessao = state.user, token = ++tokens.manage;
  if (inicio) {
    M("gm","");
    $("loteUsers").disabled=true;
    $("users").innerHTML=skList();
    $("gruposEfetivo").dataset.grupo="todos";
    $("indicesEfetivo").replaceChildren();
    $("gruposEfetivo").replaceChildren();
    $("efetivoTotal").textContent="";
    $("ordemEfetivo").disabled=true;
    $("consulta").inert=true;
    resetFind();
    $("batchSubmit").disabled=true;
  }
  try {
    await refreshManageData();
    if (sessao!==state.user || token!==tokens.manage) return false;
    if(guarda&&!guarda())return null;
    if ($("gm").querySelector("[data-repetir-painel]")) M("gm","");
    renderBatch();
    renderFindFilters(inicio);
    $("consulta").inert=false;
    if (inicio && panelVisible("manage") && !$("consulta").classList.contains("hide")) $("findUser").focus();
    renderUsers();
    if (!inicio && state.find.status !== "idle") await loadFind(state.find.page, false);
    return true;
  } catch {
    if (sessao!==state.user || token!==tokens.manage) return false;
    if(guarda&&!guarda())return null;
    $("users").replaceChildren();
    $("indicesEfetivo").replaceChildren();
    $("gruposEfetivo").replaceChildren();
    $("efetivoTotal").textContent="";
    $("ordemEfetivo").disabled=true;
    $("consulta").inert=true;
    // Um erro de leitura não apaga uma seleção iniciada durante esta sessão.
    $("batchSubmit").disabled=true;
    $("loteUsers").disabled=true;
    $("gm").className = "msg e";
    $("gm").innerHTML = repetir("manage","Não foi possível carregar a gestão.");
    return false;
  }
};

// Cada modalidade tem um rascunho próprio. A seleção de cordas não é
// transportada para o teleférico nem vice-versa; Equipa/Todos partilham-na.
const modoLote=()=> $("loteUsers").dataset.filtro==="teleferico"?"teleferico":"cordas";
const chaveLote=x=>x.closest("[data-lote-area]").dataset.loteArea+":"+x.value;
const renderBatch = () => {
  const escolhas=id=>new Set([...$(id).querySelectorAll("input:checked")].map(chaveLote));
  const pessoas=escolhas("batchUsers"),manobras=escolhas("batchMoves");
  const ativos=[...state.people].sort(ordemNumero);
  $("batchUsers").innerHTML = ["cordas","teleferico"].map(area=>ativos.filter(p=>area==="teleferico"?noFiltroLote(p,"teleferico"):noFiltroLote(p,"equipa")||noFiltroLote(p,"todos")).map(p =>
    `<label class="batch-choice" data-lote-area="${area}" data-filtros="${filtrosLote.filter(f=>noFiltroLote(p,f)).join(" ")}"><input type="checkbox" value="${p.id}"><strong>${escape(p.numero_operacional || "—")}</strong>${area==="cordas"&&!emCordas(p)?'<small>Treino pontual</small>':""}</label>`
  ).join("")).join("");
  const cordas=[...state.moves].filter(m=>!isSpecialMove(m)&&m.ativo!==false).sort(byName);
  const tele=state.moves.filter(m=>isSpecialMove(m)&&m.ativo!==false);
  $("batchMoves").innerHTML = cordas.map(m=>
    `<label class="batch-choice" data-lote-area="cordas"><input type="checkbox" value="${m.id}"><strong>${escape(m.nome)}</strong></label>`
  ).join("")+(tele.length===1?posicoesLote.map(([n,nome])=>
    `<label class="batch-choice" data-lote-area="teleferico"><input type="checkbox" value="${n}"><strong>${nome}</strong></label>`
  ).join(""):"");
  for (const [id,lista] of [["batchUsers",pessoas],["batchMoves",manobras]]) {
    for (const item of $(id).querySelectorAll("input"))item.checked=lista.has(chaveLote(item));
  }
  aplicarFiltroLote();
  syncBatch();
};

const rotulosLote={equipa:"Equipa",teleferico:"Teleférico",todos:"Todos"};
function aplicarFiltroLote(){
  const filtro=$("loteUsers").dataset.filtro||"equipa", modo=modoLote();
  for(const [id,classe] of [["batchUsers","batch-user"],["batchMoves","batch-move"]]){
    const caixa=$(id);
    for(const item of caixa.querySelectorAll("[data-lote-area]")){
      const ativo=item.dataset.loteArea===modo;
      item.querySelector("input").classList.toggle(classe,ativo);
      item.classList.toggle("lote-filtrado",!ativo||(id==="batchUsers"&&!item.dataset.filtros.split(" ").includes(filtro)));
    }
    caixa.querySelector(".lote-vazio")?.remove();
    if(!caixa.querySelector("[data-lote-area]:not(.lote-filtrado)")){
      const msg=document.createElement("p");
      msg.className="empty lote-vazio";
      msg.textContent=id==="batchUsers"?"Sem operacionais neste grupo.":modo==="teleferico"?"Teleférico indisponível.":"Sem manobras de cordas.";
      caixa.append(msg);
    }
  }
  $("loteTipo").textContent=modo==="teleferico"?"Posições":"Manobras";
  $("loteUsers").textContent=rotulosLote[filtro];
  const seguinte=filtrosLote[(filtrosLote.indexOf(filtro)+1)%filtrosLote.length];
  $("loteUsers").setAttribute("aria-label",`Filtro: ${rotulosLote[filtro]}. Mostrar ${rotulosLote[seguinte]}`);
}

export function cicloFiltroLote(){
  const botao=$("loteUsers");
  botao.dataset.filtro=filtrosLote[(filtrosLote.indexOf(botao.dataset.filtro)+1)%filtrosLote.length];
  $("batchUsers").closest("details").open=true;
  aplicarFiltroLote();
  syncBatch();
}

export const selecaoLote = () => {
  const ids = cl => [...$("cf").querySelectorAll(cl+":checked")].map(x=>x.value);
  const pessoas = ids(".batch-user"), manobras = ids(".batch-move");
  const modo=modoLote();
  return { pessoas, manobras, modo, lote:prepararLoteModo(state.people,state.moves,pessoas,manobras,modo) };
};

export const syncBatch = () => {
  const { pessoas,manobras,lote,modo } = selecaoLote();
  const tele=modo==="teleferico";
  const n = pessoas.length, m = manobras.length, total = lote.pares.length;
  const visiveis = $("batchUsers").querySelectorAll("[data-filtros]:not(.lote-filtrado) input.batch-user");
  const selecionadosVisiveis = [...visiveis].filter(x=>x.checked).length;
  const ocultos=n-selecionadosVisiveis;
  $("batchUsersCount").textContent = selecionadosVisiveis+" / "+visiveis.length;
  const extra=$("loteForaFiltro");
  const outro=$("cf").querySelector(`[data-lote-area]:not([data-lote-area="${modo}"]) input:checked`);
  const textoOcultos=ocultos ? `${ocultos} ${ocultos===1?"operacional selecionado":"operacionais selecionados"} noutro filtro · ${[...$("batchUsers").querySelectorAll(".lote-filtrado input.batch-user:checked")].map(x=>x.nextElementSibling.textContent).join(", ")}` : "";
  extra.classList.toggle("hide",!ocultos&&!outro);
  extra.textContent=[textoOcultos,outro?`Seleção de ${tele?"cordas":"teleférico"} mantida separadamente.`:""].filter(Boolean).join(" · ");
  $("batchMovesCount").textContent = m+" / "+$("batchMoves").querySelectorAll(".batch-move").length;
  $("loteUsers").disabled = !!$("gm").querySelector("[data-repetir-painel]");
  $("loteMoves").disabled = !m;
  $("loteMoves").setAttribute("aria-label",tele?"Limpar posições":"Limpar manobras");
  $("lotePessoas").textContent = n;
  $("loteManobras").textContent = m;
  $("lotePessoas").nextElementSibling.textContent = n===1 ? "Operacional" : "Operacionais";
  $("loteManobras").nextElementSibling.textContent = tele ? (m===1?"Posição":"Posições") : m===1 ? "Manobra" : "Manobras";
  const btn = $("batchSubmit"), nota = $("batchPreview");
  const hoje = localDateKey(), personalizada = $("customDateToggle").checked;
  const dia = personalizada ? $("customDate").value : hoje;
  $("diaDoLote").textContent = personalizada ? "Data do registo" : "Hoje · "+formatDate(hoje);
  $("customDateToggle").nextElementSibling.textContent = personalizada ? "Usar hoje" : "Alterar";
  $("customDateToggle").setAttribute("aria-label", personalizada ? "Usar hoje" : "Alterar data do registo");
  const aviso = excecoes(lote);
  nota.classList.toggle("hide",!(aviso || lote.pontuais || lote.alterado || personalizada));
  nota.classList.toggle("aviso",!!aviso || lote.alterado);
  nota.textContent = [personalizada ? (dia ? formatDate(dia) : "Escolhe a data") : "",
    aviso ? "Excluídos · "+aviso : "",avisoPontuais(lote),lote.alterado ? "Seleção desatualizada. Revê a seleção." : ""].filter(Boolean).join(" · ");
  const resumo = $("loteResumo");
  resumo.replaceChildren();
  for (const [seletor,titulo] of [[".batch-user","Operacionais"],[".batch-move",tele?"Posições":"Manobras"]]) {
    const lista = [...$("cf").querySelectorAll(seletor+":checked")].map(x=>x.nextElementSibling.textContent);
    if (!lista.length) continue;
    const linha = document.createElement("p"), descricao = document.createElement("strong");
    descricao.textContent = titulo;
    linha.append(descricao,lista.join(seletor === ".batch-user" ? ", " : " · "));
    resumo.append(linha);
  }
  if (!n && !m) resumo.textContent=tele?"Seleciona os operacionais e as posições para preparar o registo.":"Seleciona os operacionais e as manobras para preparar o registo.";
  if (btn.classList.contains("busy")) return;
  btn.disabled = !!$("gm").querySelector("[data-repetir-painel]") || !total || lote.alterado || !dia || dia>hoje;
  btn.textContent = total ? "Rever "+contagem(total) : n&&m ? "Sem pares aplicáveis" : n ? (tele?"Faltam posições":"Faltam manobras") : m ? "Falta o efetivo" : "Rever registos";
};

export function limparLoteGuardado(){
  for(const x of $("cf").querySelectorAll(".batch-user,.batch-move"))x.checked=false;
  if(!$("cf").querySelector("[data-lote-area] input:checked")){
    $("customDateToggle").checked=false;
    $("customDate").value="";
  }
}

export const syncCustomDate = () => {
  const on = $("customDateToggle").checked;
  $("customDateWrap").classList.toggle("hide", !on);
  $("customDate").required = on;
  if (on && $("customDate").value > localDateKey()) $("customDate").value = localDateKey();
};

const starGold = (p) => p.role === "chefe_turno" ? `<span style="display:inline-flex;color:var(--yellow);font-size:1rem;line-height:1" title="Chefe de turno">★</span>` : "";
const starGestor = (p) => {
  if (p.role !== "operacional" || p.ativo === false) return "";
  if (!isChefeTurno() || state.profile?.turno_id !== p.turno_id || p.id === state.profile.id) return "";
  const filled = !!p.gestor;
  const color = filled ? "var(--red)" : "var(--sub)";
  const title = filled ? "Tem acesso à Gestão — tocar para retirar" : "Sem acesso à Gestão — tocar para dar";
  return `<span class="user-star" data-u="${p.id}" style="display:inline-flex;cursor:pointer;color:${color};font-size:1.05rem;line-height:1;padding:0 2px" title="${title}">${filled ? "★" : "☆"}</span>`;
};

// Usa as mesmas médias por pessoa da Equipa, também para a ordenação.

function decisaoCordas(p) {
  if(!isChefeTurno()||p.turno_id!==state.profile.turno_id)return "";
  const estado=porDefinir(p)?null:emCordas(p);
  const opcoes=[[true,"Integra"],[false,"Não integra"]].map(([incluir,rotulo])=>
    `<button type="button" data-decidir="${incluir}" aria-pressed="${estado===incluir}">${rotulo}</button>`).join("");
  return `<div class="g-decisao">
    <div><strong>Equipa de Cordas</strong><small>${estado===null?"Por definir. ":estado?"Conta para a prontidão. ":"Só regista treinos pontuais. "}${emRT(p)?"O teleférico é independente.":""}</small></div>
    <div class="g-opcoes" role="group" aria-label="Equipa de Cordas do n.º ${escape(p.numero_operacional)}">${opcoes}</div>
    ${p.tem_curso_cordas===false?'<small class="g-curso">RU ou RA por confirmar</small>':""}
  </div>`;
}

export const renderUsers = () => {
  const container = $("users"), ordem = $("ordemEfetivo").value;
  const abertos = new Set([...container.querySelectorAll(".g-pessoa[open]")].map(el=>el.dataset.pessoa));
  const ativos = state.people.filter(membroCID);
  const cordas = state.moves.filter(m => !isSpecialMove(m)), tele = state.moves.filter(isSpecialMove);
  const geral = metricsForPeople(ativos);
  const valores = new Map(geral.individuais.map(({p,valor})=>[p.id,valor]));
  $("indicesEfetivo").innerHTML = [["Geral",geral],["Cordas",metricsForPeople(ativos,cordas)],["Teleférico",metricsForPeople(ativos,tele)]]
    .map(([titulo,indice])=>`<div><span>${titulo}</span><strong>${percentagem(indice.valor)}</strong>
      ${barraProntidao(indice.valor)}<small>${indice.elegiveis} ${indice.elegiveis===1?"elegível":"elegíveis"}</small></div>`).join("");
  const filtros=$("gruposEfetivo");
  const grupos=[["todos","Efetivo",ativos],["cordas","Cordas",ativos.filter(emCordas)],
    ["rt","Teleférico",ativos.filter(emRT)],["pendentes","Por definir",ativos.filter(porDefinir)]];
  const atual=grupos.find(([k])=>k===filtros.dataset.grupo)||grupos[0];
  filtros.innerHTML=grupos.map(([k,label,grupo])=>`<button type="button" data-listar="${k}" aria-pressed="${k===atual[0]}">
     <strong>${grupo.length}</strong><span>${label}</span></button>`).join("");
  const visiveis=atual[2];
  $("efetivoTotal").textContent=visiveis.length;
  $("ordemEfetivo").disabled=ativos.length<2;
  visiveis.sort((a,b)=>{
    const x=valores.get(a.id), y=valores.get(b.id);
    if (ordem==="numero" || x===y) return ordemNumero(a,b);
    if (x==null || y==null) return x==null ? 1 : -1;
    return ordem==="menor" ? x-y : y-x;
  });
  const ficha = p => {
    const nome = p.nome || nomeFromEmail(p.email) || "";
    const num = escape(p.numero_operacional || "—"), valor = valores.get(p.id);
    const papel = p.role==="chefe_turno" ? "Chefe de turno" : p.role==="externo" ? "Externo" : p.gestor ? "Gestor" : "Operacional";
    const manobras = applicableMovesForUser(p.id).filter(m => !isSpecialMove(m));
    const praticas = manobras.map(m=>{
      const dt = state.latestAll.get(pairKey(p.id,m.id));
      const [,dot] = estadoFromRecord(dt);
      const quando = !dt || isFutureRecord(dt) ? "Sem registo" : daysForRecord(dt)===0 ? "Hoje" : formatDate(dt)+" · "+diasCurtos(daysForRecord(dt));
      return `<div class="g-pratica"><i class="dot ${dot}"></i><strong>${escape(m.nome)}</strong><small>${quando}</small></div>`;
    }).join("");
    const rt = tele.length && state.specialAssignments.has(String(p.id));
    const chefe = isChefeTurno() && p.id!==state.profile.id && p.role==="operacional" && state.profile.turno_id===p.turno_id;
    return `<details class="surface g-pessoa" data-pessoa="${p.id}" ${abertos.has(String(p.id))?"open":""}>
      <summary><span class="g-numero">${num}</span>
      <span class="g-identidade"><strong>${escape(nome || papel)}</strong>${nome?`<small>${papel}</small>`:""}<small class="g-pertenca" data-cor="${porDefinir(p)?"pendente":emCordas(p)?"sim":"nao"}">${porDefinir(p)?"Cordas por definir":emCordas(p)?"Cordas":"Fora de Cordas"}${rt?" · Teleférico":""}</small></span>
      ${barraProntidao(valor)}<strong class="g-pct" aria-label="Prontidão ${percentagem(valor)}">${percentagem(valor)}</strong></summary>
      <div class="g-detalhe">
        ${decisaoCordas(p)}
        <div class="g-acoes">
          <button type="button" class="secondary" data-historico="${p.id}">Ver histórico</button>
          ${chefe?`<button type="button" class="secondary g-gerir" aria-expanded="false" aria-controls="acesso-${p.id}">Gerir acesso</button>`:""}
        </div>
        ${chefe?`<div id="acesso-${p.id}" class="g-acoes g-acesso hide">
          ${p.tem_conta===false&&!p.gestor?"<small>Sem conta de acesso</small>":`<button type="button" class="secondary user-star" data-u="${p.id}">${p.gestor?"Retirar acesso à Gestão":"Dar acesso à Gestão"}</button>`}
          <button type="button" class="g-perigo del" data-u="${p.id}">${POWER}Desativar</button>
        </div>`:""}
        ${praticas?`<h4>Resgate com cordas <span>${emCordas(p)?percentagem(metricsForPeople([p],cordas).valor):"Treino pontual"}</span></h4><div class="g-praticas">${praticas}</div>`:""}
        ${rt?`<h4>Teleférico</h4><p>${resumoRT(dadosRT(p.id))}</p><div class="g-posicoes">${telePosChips(p.id)}</div>`:""}
        ${!rt&&!praticas?'<p class="empty">Sem manobras atribuídas.</p>':""}
      </div>
    </details>`;
  };
  const [equipa,outros]=separarCordas(visiveis);
  const secao=(titulo,lista)=>`<section class="g-efetivo-grupo"><h4 class="efetivo-grupo-titulo">${titulo}<span class="g-conta">${lista.length}</span></h4>${lista.map(ficha).join("")||'<p class="empty">Sem elementos neste grupo.</p>'}</section>`;
  container.innerHTML = atual[0]==="todos" ? secao("Equipa de resgate com cordas",equipa)+secao("Restantes operacionais do turno",outros) :
    visiveis.map(ficha).join("") || `<p class="empty">${atual[0]==="pendentes"?"Todas as decisões de Cordas estão registadas.":"Sem operacionais neste grupo."}</p>`;
};

const renderFindFilters = (reset = false) => {
  const findUser = $("findUser"), findMove = $("findMove"), findDate = $("findDate");
  const currentUser = reset ? "" : findUser.value;
  const currentMove = reset ? "" : findMove.value;
  findUser.innerHTML = '<option value="">Todos</option>' + state.people.map(p => `<option value="${p.id}">${escape([p.numero_operacional,p.nome].filter(Boolean).join(" · "))}${p.so_teleferico ? " · só teleférico" : ""}</option>`).join("");
  const opcoes = (nome,lista) => lista.length ? `<optgroup label="${nome}">${lista.map(m=>
    `<option value="${m.id}">${escape(m.nome)}</option>`).join("")}</optgroup>` : "";
  findMove.innerHTML = '<option value="">Todas</option>' + opcoes("Resgate com cordas",state.moves.filter(m=>!isSpecialMove(m))) +
    opcoes("Teleférico",state.moves.filter(isSpecialMove));
  if (reset) { findUser.value = ""; findMove.value = ""; findDate.value = ""; }
  else {
    findUser.value = [...findUser.options].some(o => o.value === currentUser) ? currentUser : "";
    findMove.value = [...findMove.options].some(o => o.value === currentMove) ? currentMove : "";
  }
  findDate.max = localDateKey();
  // Se um filtro deixou de ser válido, uma pesquisa mais ampla exige uma nova seleção.
  if (currentUser!==findUser.value || currentMove!==findMove.value) state.selected.clear();
};

const getFindFilters = () => {
  const userId = $("findUser").value, moveId = $("findMove").value;
  let date = $("findDate").value;
  const today = localDateKey();
  if (date && date > today) { date = today; $("findDate").value = today; }
  return { userId, moveId, date };
};

const resetFind = () => { clearTimeout(flags.findTimer); ++tokens.find; state.find = { rows: [], total: 0, page: 1, status: "idle" }; state.selected.clear(); renderFind(); };
export { resetFind };

export const loadFind = async (page = 1, clearSelection = false) => {
  const filters = getFindFilters();
  if (!filters.userId && !filters.moveId && !filters.date) return resetFind();
  if (clearSelection) state.selected.clear();
  state.find.status = "loading"; state.find.page = page; renderFind();
  const token = ++tokens.find;
  try {
    const from = (page - 1) * FIND_PAGE, to = from + FIND_PAGE - 1;
    let query = db.from("registos")
      .select("id,realizado_em,user_id,manobra_id,posicao,manobras(nome)", { count: "exact" })
      .order("realizado_em", { ascending: false }).order("id", { ascending: false });
    if (filters.userId) query = query.eq("user_id", filters.userId);
    if (filters.moveId) query = query.eq("manobra_id", filters.moveId);
    if (filters.date) query = query.gte("realizado_em", filters.date).lt("realizado_em", nextDateKey(filters.date));
    // Cada pesquisa fica limitada ao efetivo visível.
    if (visibleTurnoId() != null) {
      const ids = state.people.map(p => p.id);
      if (!ids.length) { resetFind(); return; }
      query = query.in("user_id", ids);
    }
    const { data, error, count } = await query.range(from, to);
    if (token !== tokens.find) return;
    if (error) throw error;
    state.find.rows = data || [];
    state.find.total = typeof count === "number" ? count : state.find.rows.length;
    if (!state.find.total) state.selected.clear();
    const pages = Math.max(1, Math.ceil(state.find.total / FIND_PAGE));
    if (page > pages && state.find.total > 0) return loadFind(pages, false);
    state.find.page = page; state.find.status = "done"; renderFind();
  } catch (_) {
    if (token !== tokens.find) return;
    state.find.status = "error"; state.find.rows = []; state.find.total = 0; renderFind();
  }
};

const renderFind = () => {
  const all = $("all"), st = state.find.status;
  $("limparConsulta").disabled = st === "idle";
  if (st === "idle") all.innerHTML = "";
  else if (st === "loading") all.innerHTML = '<div class="all-list">' + skList(5, 40) + '</div>';
  else if (st === "error") all.innerHTML = '<button class="secondary" id="repetirConsulta" type="button">Tentar novamente</button>';
  else if (!state.find.rows.length) all.innerHTML = "";
  else {
    const numeros = new Map(state.people.map(p=>[p.id,p.numero_operacional]));
    all.innerHTML = state.find.rows.map(x => {
      const checked = state.selected.has(String(x.id)) ? " checked" : "";
      return `<label class="g-resultado"><input class="all-check" type="checkbox" value="${x.id}"${checked}>
        <span class="g-numero">${escape(numeros.get(x.user_id) || "—")}</span>
        <strong>${escape(x.manobras?.nome || "—")}${x.posicao ? " · Posição " + escape(posLabel(x.posicao)) : ""}</strong>
        <small>${formatDate(x.realizado_em)}</small></label>`;
    }).join("");
  }
  const pages = Math.max(1, Math.ceil(state.find.total / FIND_PAGE));
  $("allPager").classList.toggle("hide", st !== "done" || state.find.total <= FIND_PAGE);
  $("allPageInfo").textContent = `Página ${pages ? state.find.page : 1} de ${pages}`;
  $("allPrev").disabled = state.find.page <= 1;
  $("allNext").disabled = state.find.page >= pages;
  syncSelectionUI();
};

export const syncSelectionUI = () => {
  const n = state.selected.size, btn = $("deleteSelected");
  btn.classList.toggle("hide", n === 0);
  btn.disabled = n === 0 || state.find.status !== "done";
  const label = n ? `Eliminar ${n} selecionado${n === 1 ? "" : "s"}` : "Eliminar selecionados";
  btn.title = label; btn.setAttribute("aria-label", label);
  updateFindSummary();
};

const updateFindSummary = () => {
  let text; const st = state.find.status;
  if (st === "idle") text = "Escolhe um operacional, uma manobra ou uma data.";
  else if (st === "loading") text = "A localizar registos…";
  else if (st === "error") text = "Não foi possível localizar registos.";
  else text = state.find.total ? contagem(state.find.total) : "Nenhum registo encontrado.";
  if (st === "done" && state.selected.size) text += ` · ${state.selected.size} selecionado${state.selected.size === 1 ? "" : "s"}`;
  $("findSummary").textContent = text;
};

export const openPasswordConfirm = (title, description, confirmLabel) => {
  return new Promise(resolve => {
    const modal = $("passModal");
    if (!modal) { resolve(false); return; }
    if (flags.passResolver) flags.passResolver(false);
    flags.passResolver = resolve;
    $("passModalTitle").textContent = title;
    $("passModalDesc").textContent = description;
    $("passModalInput").value = "";
    $("passModalMsg").className = "msg"; $("passModalMsg").textContent = "";
    const btn = $("passModalConfirm");
    btn.textContent = confirmLabel || "Confirmar";
    btn.disabled = false; btn.classList.remove("busy");
    modal.classList.remove("hide"); modal.style.zIndex = "1300"; document.body.style.overflow = "hidden";
    setTimeout(() => $("passModalInput").focus(), 50);
  });
};

export const closePasswordConfirm = (result) => {
  $("passModalInput").value = "";
  if (flags.passResolver) { flags.passResolver(result); flags.passResolver = null; }
  const modal = $("passModal");
  if (modal) modal.classList.add("hide");
  document.body.style.overflow = "";
};

export const verifyPasswordAndConfirm = async () => {
  const password = $("passModalInput").value, msg = $("passModalMsg");
  if (!password) { msg.className = "msg e"; msg.textContent = "Introduz a tua palavra-passe."; return; }
  if (!state.user?.email) { msg.className = "msg e"; msg.textContent = "Não foi possível identificar o utilizador atual."; return; }
  const btn = $("passModalConfirm");
  const pending = flags.passResolver, user = state.user;
  if (!pending || btn.disabled) return;
  btn.disabled = true; btn.classList.add("busy");
  try {
    const { data, error } = await db.auth.signInWithPassword({ email: user.email, password });
    if (pending !== flags.passResolver || user !== state.user) return;
    if (error || data?.user?.id !== user.id) {
      msg.className = "msg e";
      msg.textContent = "Não foi possível confirmar a palavra-passe. Verifica os dados e a ligação.";
      return;
    }
    closePasswordConfirm(true);
  } catch {
    if (pending === flags.passResolver) {
      msg.className = "msg e"; msg.textContent = "Falha na confirmação. Tenta novamente.";
    }
  } finally {
    if (!flags.passResolver || pending === flags.passResolver) {
      btn.disabled = false; btn.classList.remove("busy");
    }
  }
};

export const updateModalOverflow = () => {
  const anyOpen = document.querySelector(".modal-overlay:not(.hide)");
  document.body.style.overflow = anyOpen ? "hidden" : "";
};

export const openSimpleModal = (id) => {
  const m = $(id);
  if (!m) return;
  m.classList.remove("hide");
  m.style.zIndex = "1000";
  updateModalOverflow();
};

export const closeSimpleModal = (id) => {
  const m = $(id);
  if (!m) return;
  m.classList.add("hide");
  updateModalOverflow();
};

export const closeModals = () => {
  modalCursos.fechar(false);
  if (flags.confirmResolver) $("confirmCancel").click();
  if (flags.cancelarPosicao) flags.cancelarPosicao();
  closePasswordConfirm(false);
  document.querySelectorAll(".modal-overlay").forEach(m => m.classList.add("hide"));
  updateModalOverflow();
};

/* ================= RELATÓRIO MENSAL DE AUDITORIA ================= */
let lastAuditRows = null;
let lastAuditMonth = "";

const fmtTs = (ts) => {
  const d = new Date(ts);
  if (isNaN(d)) return "—";
  return formatDate(hoje(d)) + " " + d.toLocaleTimeString("pt-PT", { timeZone:"Europe/Lisbon", hour: "2-digit", minute: "2-digit" });
};
const personLabel = (id) => {
  const p = state.people.find(p => p.id === id);
  return p ? (p.nome || p.numero_operacional) : "—";
};
const moveLabel = (id) => {
  const m = state.moves.find(m => String(m.id) === String(id));
  return m ? m.nome : "—";
};

const categorizeAudit = (rows) => {
  const regInserts = rows.filter(a => a.tabela === "registos" && a.operacao === "INSERT");
  const regDeletes = rows.filter(a => a.tabela === "registos" && a.operacao === "DELETE");
  const newUsers = rows.filter(a => a.tabela === "profiles" && a.operacao === "INSERT");
  const deactMap = new Map();
  rows.filter(a => a.tabela === "profiles" && a.operacao === "UPDATE" && a.dados_novos && (a.dados_novos.ativo === false || a.dados_novos.modo === "desativar"))
    .forEach(a => deactMap.set(a.registo_id, a));
  const deactivated = [...deactMap.values()];
  const moveChanges = rows.filter(a => a.tabela === "manobras");
  return { regInserts, regDeletes, newUsers, deactivated, moveChanges };
};

export const renderAuditReport = async (monthKey) => {
  const box = $("auditReport");
  if (!box) return;
  if (!isCordas()) { box.innerHTML = '<p class="empty">Apenas o chefe das cordas pode ver auditoria.</p>'; return; }
  box.innerHTML = '<div class="mine-list">' + skList(5, 40) + '</div>';
  const [y, m] = String(monthKey).split("-").map(Number);
  if (!y || !m) { box.innerHTML = '<p class="empty">Escolhe um mês.</p>'; return; }
  const start = inicioLisboa(iso(y,m,1)), end = inicioLisboa(iso(y,m+1,1));
  const { data, error } = await fetchAllPages((lo,hi) => db.from("auditoria").select("*",{count:"exact"})
    .gte("criado_em", start).lt("criado_em", end)
    .order("criado_em", { ascending:true }).order("id").range(lo,hi));
  if (error) { box.innerHTML = `<p class="empty">Erro: ${escape(error.message)}</p>`; return; }
  const rows = data || [];
  lastAuditRows = rows; lastAuditMonth = monthKey;
  const c = categorizeAudit(rows);
  const list = (items, fn, emptyMsg) => items.length
    ? `<div class="mine-list">` + items.map(fn).join("") + `</div>`
    : `<p class="empty">${emptyMsg}</p>`;
  const h = [];
  h.push(`<h3 style="margin:6px 0">1. Registos de manobras efetuados (${c.regInserts.length})</h3>`);
  h.push(list(c.regInserts, a => { const dn = a.dados_novos || {};
    return `<div class="mine-row"><strong>${escape(moveLabel(dn.manobra_id))} — ${escape(personLabel(dn.user_id))}</strong><small>por ${escape(a.user_numero || personLabel(a.user_id))} · ${fmtTs(a.criado_em)}</small></div>`;
  }, "Sem registos de manobras neste mês."));
  h.push(`<h3 style="margin:14px 0 6px">2. Novos utilizadores (${c.newUsers.length})</h3>`);
  h.push(list(c.newUsers, a => { const dn = a.dados_novos || {};
    return `<div class="mine-row"><strong>${escape(dn.nome || dn.numero_operacional || "—")}</strong><small>nº ${escape(dn.numero_operacional || "—")} · ${fmtTs(a.criado_em)}</small></div>`;
  }, "Sem novos utilizadores neste mês."));
  h.push(`<h3 style="margin:14px 0 6px">3. Utilizadores desativados (${c.deactivated.length})</h3>`);
  h.push(list(c.deactivated, a =>
    `<div class="mine-row"><strong>${escape(personLabel(a.registo_id))}</strong><small>por ${escape(a.user_numero || "—")} · ${fmtTs(a.criado_em)}</small></div>`,
  "Sem utilizadores desativados neste mês."));
  h.push(`<h3 style="margin:14px 0 6px">4. Alterações a manobras (${c.moveChanges.length})</h3>`);
  h.push(list(c.moveChanges, a => { const old = a.dados_antigos || {}, nw = a.dados_novos || {};
    let desc = a.operacao === "INSERT" ? `Criada: ${escape(nw.nome || "—")}` : a.operacao === "DELETE" ? `Eliminada: ${escape(old.nome || "—")}` : `Alterada: ${escape(old.nome || "—")} → ${escape(nw.nome || "—")}`;
    return `<div class="mine-row"><strong>${desc}</strong><small>${escape(a.user_numero || "—")} · ${fmtTs(a.criado_em)}</small></div>`;
  }, "Sem alterações a manobras neste mês."));
  h.push(`<h3 style="margin:14px 0 6px">5. Registos eliminados (${c.regDeletes.length})</h3>`);
  h.push(list(c.regDeletes, a => { const da = a.dados_antigos || {};
    return `<div class="mine-row"><strong>${escape(moveLabel(da.manobra_id))} — ${escape(personLabel(da.user_id))}</strong><small>eliminado por ${escape(a.user_numero || "—")} · ${fmtTs(a.criado_em)}</small></div>`;
  }, "Sem registos eliminados neste mês."));
  box.innerHTML = h.join("");
};

export const exportAuditCSV = () => {
  if (!lastAuditRows) { M("gm", "Gera primeiro o relatório.", "e"); return; }
  const c = categorizeAudit(lastAuditRows);
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const L = [];
  L.push(["Secção", "Descrição", "Detalhe", "Quando"].map(esc).join(";"));
  c.regInserts.forEach(a => { const dn = a.dados_novos || {};
    L.push([esc("Registos de manobras"), esc(`${moveLabel(dn.manobra_id)} — ${personLabel(dn.user_id)}`), esc(`por ${a.user_numero || personLabel(a.user_id)}`), esc(fmtTs(a.criado_em))].join(";")); });
  c.newUsers.forEach(a => { const dn = a.dados_novos || {};
    L.push([esc("Novos utilizadores"), esc(dn.nome || dn.numero_operacional || "—"), esc(`nº ${dn.numero_operacional || "—"}`), esc(fmtTs(a.criado_em))].join(";")); });
  c.deactivated.forEach(a =>
    L.push([esc("Utilizadores desativados"), esc(personLabel(a.registo_id)), esc(`por ${a.user_numero || "—"}`), esc(fmtTs(a.criado_em))].join(";")));
  c.moveChanges.forEach(a => { const old = a.dados_antigos || {}, nw = a.dados_novos || {};
    const d = a.operacao === "INSERT" ? `Criada: ${nw.nome || "—"}` : a.operacao === "DELETE" ? `Eliminada: ${old.nome || "—"}` : `Alterada: ${old.nome || "—"} → ${nw.nome || "—"}`;
    L.push([esc("Alterações a manobras"), esc(d), esc(a.user_numero || "—"), esc(fmtTs(a.criado_em))].join(";")); });
  c.regDeletes.forEach(a => { const da = a.dados_antigos || {};
    L.push([esc("Registos eliminados"), esc(`${moveLabel(da.manobra_id)} — ${personLabel(da.user_id)}`), esc(`eliminado por ${a.user_numero || "—"}`), esc(fmtTs(a.criado_em))].join(";")); });
  const csv = "\uFEFF" + L.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const aEl = document.createElement("a");
  aEl.href = url; aEl.download = `auditoria_${lastAuditMonth}.csv`;
  document.body.appendChild(aEl); aEl.click(); aEl.remove();
  URL.revokeObjectURL(url);
  toast("CSV exportado.", "ok");
};
