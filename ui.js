import {ler} from "./resiliencia.js";
import { situacaoHoje, prepararLote, contagem, excecoes } from "./registo.js";
import { nomePosicao } from "./instrucao.js";
import { montarPainel } from "./painel.js";
import { inicioJanela, frequencias } from "./instrucao.js";
import { hoje, validadeCurso, limitesCurso, periodo, inicioLisboa, iso } from "./datas.js";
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
  estadoFromRecord, daysForRecord, isFutureRecord,
  ordenaHistorico, cursoAtivo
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
    if (e.key === "Escape") done(false);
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
  return state.moves.filter(m => aplicavel(p,m)).sort((a,b) => Number(isSpecialMove(a))-Number(isSpecialMove(b)) || byName(a,b));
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
  const dt = meus.latestAll.get(pairKey(state.user.id,m.id));
  const rt = tele && teleferico(state.user.id,meus.telePosData,ref);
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

export const renderMine = async (force = false, manterLista = false) => {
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
    renderMineDom();
  } catch (_) {
    if (token !== tokens.mine) return;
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
  const applicable = applicableMovesForUser(state.user?.id);
  const ref = localDateKey(), meus = criarEstado();
  for (const r of state.myRows) acumular(meus, { ...r, user_id:state.user.id }, ref);
  if (state.profile && interno(state.profile)) {
    painelInstrucao("planoMeu", [state.profile], { meu:true, estado:meus, ref });
  }
  const diarias = state.myRows.filter(r=>r.realizado_em===ref);
  $("diaRegisto").textContent = "Hoje · "+formatDate(ref);
  $("diaRegisto").dateTime = ref;
  $("totalHoje").disabled = false;
  $("totalHoje").textContent = contagem(diarias.length);
  $("totalHoje").setAttribute("aria-label",contagem(diarias.length)+" hoje. Abrir histórico.");
  const meuPerfil = state.people.find(p=>String(p.id)===String(state.user.id));
  resumoProntidao(true,meuPerfil ? [meuPerfil] : [],meus,ref);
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

const auditPosBadge = (r) => {
  const col = CORES[estadoFromRecord(r.data)[0]];
  return ` <span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:5px;background:${col.bg};border:1px solid ${col.bd};vertical-align:middle;font-size:.68rem;font-weight:700;color:${col.bd}">${posLabel(r.posicao)}</span>`;
};

const posLabel = (p) => p === 3 ? "T" : p === 4 ? "VE" : String(p);
const POS_INFO = { 1: { t: "P1", d: "Posição 1 — Resgatador" }, 2: { t: "P2", d: "Posição 2 — Resgatador" }, 3: { t: "P3", d: "Posição 3 — Terra" } };
const teleBadge = (p) => {
  if (p.so_teleferico) return { t: "ST", d: "Só teleférico" };
  if (state.specialAssignments.has(String(p.id)))   return { t: "T", d: "Curso de teleférico" };
  return null;
};

export const renderOverview = async () => {
  const box = $("ov");
  box.innerHTML = skList(3, 80);
  await loadMoves();
  await Promise.all([loadPeople(), loadLatestAll(), loadSpecialAssignments()]);
  const turnos = await loadTurnos();
  
  await loadExternos();
  const teleMv = state.moves.find(m => isSpecialMove(m));
  if (teleMv) await loadTelePosData(teleMv.id);
  if (state.overviewTurno) { renderTurnoDetail(turnos); return; }
    if (state.overviewTele) {
    const teleMove = state.moves.find(m => isSpecialMove(m));
    if (teleMove) await loadTelePosData(teleMove.id);
    renderTelefericoDetail(turnos);
    return;
  }

  const ops = selecionar(state.people).filter(p => turnos.some(t => t.id === p.turno_id));
  const per = turnos.map(t => ({ t, m:metricsForPeople(ops.filter(p => p.turno_id === t.id)) }));
  const company = metricsForPeople(ops);
  const tele = metricsForPeople(ops,state.moves.filter(isSpecialMove));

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
    <div id="planoCompanhia"></div>`;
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
  const rtVal = assigned.filter(p => p.curso_rt).map(p => ({ p, lab: "RT", d: p.curso_rt }));
  rtVal.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  $("ov").innerHTML = `<div class="tele-topo">
      <button id="ovBack" class="secondary" type="button">← Visão geral</button>
      <h2 style="margin:0;position:absolute;left:50%;transform:translateX(-50%);color:var(--navy);font-size:1.3rem;white-space:nowrap">Teleférico</h2>
    </div>
    <div id="planoTele"></div>
    <div style="display:grid;gap:12px">
      ${perTurno.map(x => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--white);box-shadow:var(--shadow-soft)">
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,122px),1fr));gap:6px">
          <div style="display:flex;align-items:center;justify-content:center;min-height:64px">${ringWithBadge(x.m.pct, 56, 6, x.t.nome)}</div>
          ${x.list.map(p => personCard(p)).join("")}<small style="grid-column:1/-1">${elegiveis(x.m)}</small>
        </div>
      </div>`).join("")}
      ${extList.length ? `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--white);box-shadow:var(--shadow-soft)">
        <h3 style="margin:0 0 10px;font-size:1rem;font-weight:800;color:var(--navy)">Externos · fora da média</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,122px),1fr));gap:6px">${extList.map(p => personCard(p, true)).join("")}</div>
      </div>` : ""}
    </div>
    ${valGrid("Validade do RT (16 mais antigos)", rtVal.slice(0, 16))}`;
  painelInstrucao("planoTele",assigned.filter(interno),{soTele:true,turnos});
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

export const renderCordasManobras = async () => {
  const box = $("mv");
  box.innerHTML = skList(3, 60);
  const { data, error } = await ler(()=>db.from("manobras").select("id,nome,ativo,especial").order("nome")).catch(error=>({error}));
  if (error) { box.innerHTML = repetir("mv","Não foi possível obter as manobras."); return false; }

  const ativas = (data || []).filter(m => m.ativo);
  const inativas = (data || []).filter(m => !m.ativo);

  const linha = (m, isEsp = false) => `
    <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--white);box-shadow:var(--shadow-soft);position:relative">
      <div style="flex:1;min-width:0">
        <div style="font-weight:800;font-size:.9rem;color:var(--navy);line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escape(m.nome)}</div>
        ${isEsp ? `<small style="font-size:.68rem;color:var(--muted);font-weight:650">Manobra especial — protegida</small>` : ""}
      </div>
      ${isEsp
        ? `<span style="display:inline-flex;align-items:center;gap:3px;padding:3px 8px;border-radius:10px;background:var(--blue-soft);border:1px solid var(--line-dark);font-size:.68rem;font-weight:800;color:var(--navy);white-space:nowrap">🔒 Protegida</span>`
        : `<div style="display:flex;gap:5px">
            <button class="secondary mv-rename" data-i="${m.id}" data-n="${escape(m.nome)}" type="button" style="min-height:32px;min-width:32px;padding:0;font-size:.85rem" title="Renomear" aria-label="Renomear">✏️</button>
            ${m.ativo
              ? `<button class="deact-btn mv-disable" data-i="${m.id}" data-n="${escape(m.nome)}" type="button" title="Desativar" aria-label="Desativar">${POWER}</button>`
              : `<button class="secondary mv-enable" data-i="${m.id}" data-n="${escape(m.nome)}" type="button" style="min-height:32px;min-width:32px;padding:0;font-size:.85rem;color:var(--green);border-color:var(--green)" title="Reativar" aria-label="Reativar">✓</button>`}
          </div>`}
    </div>`;

  box.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap">
      <h2>Manobras</h2>
      <span style="padding:2px 9px;border-radius:10px;background:var(--blue-soft);color:var(--navy);font-size:.72rem;font-weight:800;border:1px solid var(--line)">${ativas.length} ativa${ativas.length === 1 ? "" : "s"}</span>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:16px;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--white);box-shadow:var(--shadow-soft);align-items:center">
      <input id="mvNew" placeholder="Nome da nova manobra" style="flex:1;min-width:0">
      <button id="mvAdd" class="primary" type="button" style="flex:0 0 auto;width:auto;padding:10px 18px">+ Criar</button>
    </div>

    <div style="display:grid;gap:8px">
      ${porArea(ativas,m=>linha(m,isSpecialMove(m))) || '<p class="empty">Sem manobras ativas.</p>'}
    </div>

    ${inativas.length ? `
    <details style="margin-top:20px;border:1px solid var(--line);border-radius:10px;background:var(--blue-pale);overflow:hidden">
      <summary style="cursor:pointer;padding:12px 14px;font-weight:800;font-size:.85rem;color:var(--navy);user-select:none;display:flex;align-items:center;gap:8px">
        <span style="padding:2px 8px;border-radius:10px;background:var(--line);color:var(--navy);font-size:.68rem;font-weight:800">${inativas.length}</span>
        Desativadas
      </summary>
      <div style="padding:10px 14px 14px;display:grid;gap:8px">
        ${inativas.map(m => linha(m, false)).join("")}
      </div>
    </details>
    ` : ""}

    <div id="mvm" class="msg" role="alert"></div>`;
};

let lastReportHTML = "";
let auditRows = [];
let auditFilters = { from: "", to: "", turno: "", move: "", num: "", mode: "manobras" };
let auditPage = 1;
const AUDIT_PAGE = 200;
let auditAlterRows = [];

const monthStr = () => hoje().slice(0,7);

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

const loadAuditData = async () => {
  const turnos = await loadTurnos();
  await loadMoves();
  await loadPeople();
  const from = auditFilters.from || `${monthStr()}-01`;
  const to = auditFilters.to || localDateKey();
  const { data, error } = await fetchAllPages((lo,hi) => db.from("registos")
    .select("id,realizado_em,user_id,manobra_id,criado_em,criado_por,posicao", { count: "exact" })
    .gte("realizado_em", from)
    .lte("realizado_em", to)
    .order("realizado_em", { ascending: false }).order("id").range(lo,hi));
  if (error) throw error;
  const pMap = new Map(state.people.map(p => [String(p.id), p]));
  const hist = await carregarHistorico(turnos, hoje());
  auditRows = (data || []).map(r => {
    const pessoa = hist.consultar("profiles",r.user_id,r.realizado_em);
    const manobra = hist.consultar("manobras",r.manobra_id,r.realizado_em);
    const p = pessoa.valor || pMap.get(String(r.user_id));
    const m = manobra.valor || state.moves.find(item => item.id === r.manobra_id);
    const turno = p?.turno_id == null ? null : hist.consultar("turnos",p.turno_id,r.realizado_em);
    const estimado = pessoa.estimado || manobra.estimado || turno?.estimado || !pessoa.valor || !manobra.valor;
    const regDate = r.criado_em ? hoje(new Date(r.criado_em)) : "";
    return {
      id: r.id,
      data: r.realizado_em,
      regDate,
      estimado, turno: turno?.valor?.nome || (p?.turno_id ? "T"+p.turno_id : ""),
      turno_id: p?.turno_id || null,
      num: p?.numero_operacional || "—",
      manobra: m?.nome || "—",
      manobra_id: r.manobra_id, posicao: r.posicao || null,
      user_id: r.user_id,
      criador: (pMap.get(String(r.criado_por))?.numero_operacional || pMap.get(String(r.criado_por))?.nome || nomeFromEmail(pMap.get(String(r.criado_por))?.email)) || "—"
    };
  });
};

const loadAuditAlterations = async () => {
  const from = auditFilters.from || `${monthStr()}-01`;
  const to = auditFilters.to || localDateKey();
  const start = inicioLisboa(from), end = inicioLisboa(nextDateKey(to));
  const { data, error } = await fetchAllPages((lo,hi) => db.from("auditoria").select("*", { count: "exact" })
    .gte("criado_em",start).lt("criado_em",end)
    .order("criado_em", { ascending: false }).order("id").range(lo,hi));
  if (error) throw error;
  auditAlterRows = data;
};

const alterPersonId = (a) => a.tabela === "registos" ? ((a.dados_antigos && a.dados_antigos.user_id) || (a.dados_novos && a.dados_novos.user_id)) : a.registo_id;

const describeAlter = (a) => {
  const op = String(a.operacao || "").toUpperCase();
  const old = a.dados_antigos || {}, nw = a.dados_novos || {};
  const numRaw = nw.numero_operacional || old.numero_operacional;
  const num = numRaw ? `nº ${numRaw}` : (nw.nome || old.nome || nomeFromEmail(nw.email || old.email) || "—");
  const roleLbl = (r) => r === "externo" ? "externo" : r === "chefe_turno" ? "chefe de turno" : r === "chefe_cordas" ? "Chefe das Cordas" : "operacional";
  if (a.tabela === "profiles") {
    if (op === "INSERT") return `${num} criado (${roleLbl(nw.role)})`;
    if (op === "DELETE") return `${num} removido`;
    if (old.ativo !== nw.ativo) {   const base = nw.ativo === false ? `${num} desativado` : `${num} reativado`;   const trocouNum = old.numero_operacional !== nw.numero_operacional ? ` (nº ${old.numero_operacional || "—"} → ${nw.numero_operacional || "—"})` : "";   return base + trocouNum; }
    if (old.role !== nw.role) {
      if (nw.role === "chefe_cordas") return `${num} assume a Chefia das Cordas`;
      if (old.role === "chefe_cordas") return `${num} deixa a Chefia das Cordas`;
      if (nw.role === "chefe_turno") return `${num} promovido a Chefe de turno ${nw.turno_id ? "T" + nw.turno_id : ""}`;
      if (old.role === "chefe_turno" && nw.role === "operacional") return `${num} passa a operacional`;
      if (nw.role === "externo") return `${num} tornado externo (${nw.quartel || "—"}${nw.turno_origem ? " · " + nw.turno_origem : ""})`;
      if (old.role === "externo" && nw.role === "operacional") return `${num} importado para a CID ${nw.turno_id ? "T" + nw.turno_id : ""}`;
      return `${num} · papel: ${roleLbl(old.role)} → ${roleLbl(nw.role)}`;
    }
    if (old.numero_operacional !== nw.numero_operacional) return `nº ${old.numero_operacional} → ${nw.numero_operacional}`;
    if (old.turno_id !== nw.turno_id) return `${num} · mudança de turno ${old.turno_id ? "T" + old.turno_id : "—"} → ${nw.turno_id ? "T" + nw.turno_id : "—"}`;
    if (old.curso_rt !== nw.curso_rt) return `${num} · Curso RT → ${nw.curso_rt || "(limpo)"}`;
    if (old.curso_ru !== nw.curso_ru) return `${num} · Curso RU → ${nw.curso_ru || "(limpo)"}`;
    if (old.curso_ra !== nw.curso_ra) return `${num} · Curso RA → ${nw.curso_ra || "(limpo)"}`;
    if (old.gestor !== nw.gestor) return nw.gestor ? `${num} recebeu acesso à Gestão` : `${num} perdeu o acesso à Gestão`;
    if (old.so_teleferico !== nw.so_teleferico) return `${num} · "só teleférico" ${nw.so_teleferico ? "ativado" : "removido"}`;
    return `${num} · perfil alterado`;
  }
  if (a.tabela === "manobras") {
    if (op === "INSERT") return `Manobra criada: ${nw.nome || "—"}`;
    if (op === "DELETE") return `Manobra eliminada: ${old.nome || "—"}`;
    if (old.nome !== nw.nome) return `Manobra renomeada: ${old.nome} → ${nw.nome}`;
    if (old.ativo !== nw.ativo) return nw.ativo ? `Manobra reativada: ${nw.nome || old.nome || "—"}` : `Manobra desativada: ${old.nome || nw.nome || "—"}`;
    return `Manobra alterada: ${nw.nome || old.nome || "—"}`;
  }
  if (a.tabela === "registos") {
    if (op === "DELETE") {
      const da = a.dados_antigos || {};
      const mNome = da._manobra || moveLabel(da.manobra_id);
      const pNome = da._pessoa || "";
      const data = da.realizado_em ? formatDate(da.realizado_em) : "";
      return `Registo eliminado: ${mNome}${pNome ? " · nº " + pNome : ""}${data ? " · feito em " + data : ""}`;
    }
    if (op === "UPDATE") return `Registo alterado: ${moveLabel((a.dados_novos || {}).manobra_id)} → ${(a.dados_novos || {}).realizado_em || ""}`;
    return `Registo: ${op}`;
  }
  if (a.tabela === "turnos") return old.nome !== nw.nome ? `Turno renomeado: ${old.nome} → ${nw.nome}` : `Turno alterado: ${nw.nome || old.nome || "—"}`;
  return `${a.tabela} · ${op}`;
};

const filteredAlter = () => auditAlterRows.filter(a => {
  const op = String(a.operacao || "").toUpperCase();
  if (a.tabela === "registos" && op === "INSERT") return false;
  if (a.tabela === "operacional_manobra") return false;
  const p = state.people.find(x => String(x.id) === String(alterPersonId(a)));
  if (auditFilters.turno && (!p || String(p.turno_id) !== auditFilters.turno)) return false;
  if (auditFilters.num && !(p && String(p.numero_operacional || "").includes(auditFilters.num))) return false;
  return true;
});
const buildAuditCombined = (mode) => {
  const pById = (id) => state.people.find(x => String(x.id) === String(id));
  const out = [];
  if (mode === "manobras") filteredAudit().forEach(r => out.push({
    sort: (r.data || "") + "T" + (r.id || ""),
    data: r.data,
    reg: r.regDate || "",
    late: !!r.regDate && r.regDate !== r.data,
    num: r.num, turno:r.turno, estimado:r.estimado,
    descRaw: r.manobra + (r.posicao ? " [" + posLabel(r.posicao) + "]" : ""),
    descHtml: escape(r.manobra) + (r.posicao ? auditPosBadge(r) : ""),
    por: r.criador,
    delId: r.id,
    reatId: null
  }));
  if (mode === "alteracoes") filteredAlter().forEach(a => {
    const p = pById(String(alterPersonId(a)));
    const d = new Date(a.criado_em);
    const dateStr = isNaN(d) ? "—" : hoje(d);
    const desc = describeAlter(a);
    const isDeact = a.tabela === "profiles" && a.dados_novos && a.dados_novos.ativo === false;
    out.push({
      sort: a.criado_em,
      data: dateStr,
      reg: "",
      late: false,
      num: p?.numero_operacional || "—",
      descRaw: desc,
      descHtml: escape(desc),
      por: a.user_numero || pById(String(a.user_id))?.numero_operacional || pById(String(a.user_id))?.nome || nomeFromEmail(pById(String(a.user_id))?.email) || (a.user_id ? "—" : "SQL"),
      delId: null,
      reatId: isDeact && p && p.ativo === false ? p.id : null
    });
  });
  out.sort((a, b) => a.sort < b.sort ? 1 : -1);
  return out;
};
export const setAuditMode = (mode) => { auditFilters.mode = mode; renderAuditTable(); };

const filteredAudit = () => auditRows.filter(r => {
  if (auditFilters.turno && String(r.turno_id) !== auditFilters.turno) return false;
  if (auditFilters.move && String(r.manobra_id) !== auditFilters.move) return false;
  if (auditFilters.num && !String(r.num || "").includes(auditFilters.num)) return false;
  return true;
});

const renderAuditTable = () => {
  const mode = auditFilters.mode || "manobras";
  const rows = buildAuditCombined(mode);
  const turnoOpts = state.turnos_cache || [];
  const moveOpts = [...(state.moves || [])];
  for (const r of auditRows) {
    if (!moveOpts.some(m => m.id === r.manobra_id)) moveOpts.push({ id:r.manobra_id, nome:r.manobra });
  }
  const pages = Math.max(1, Math.ceil(rows.length / AUDIT_PAGE));
  if (auditPage > pages) auditPage = pages;
  const pageRows = rows.slice((auditPage - 1) * AUDIT_PAGE, auditPage * AUDIT_PAGE);
  $("au").innerHTML = `<h2>Relatórios</h2>
    <div class="report-tools surface">
      <select id="rpMode" aria-label="Tipo de relatório"><option value="mensal">Mensal</option><option value="anual">Anual</option></select>
      <input type="month" id="rpMonth" aria-label="Mês" min="2000-01" max="${monthStr()}" value="${monthStr()}">
      <input type="number" id="rpYear" aria-label="Ano" class="hide" min="2000" max="${hoje().slice(0,4)}" value="${hoje().slice(0,4)}">
      <button id="rpGen" class="primary" type="button">Gerar</button>
      <button id="rpPrint" class="secondary hide" type="button">Imprimir / PDF</button>
    </div>
    <div id="rpOut" style="margin-top:14px"></div>
       <h2 style="margin-top:26px">Auditoria</h2>
    <div class="audit-tools surface">
      <div style="display:flex;flex-direction:column;gap:2px">
        <small class="muted" style="font-size:.7rem">Início</small>
        <input type="date" id="auFrom" value="${auditFilters.from || `${monthStr()}-01`}">
      </div>
      <span class="muted" style="align-self:flex-end;padding-bottom:6px">→</span>
      <div style="display:flex;flex-direction:column;gap:2px">
        <small class="muted" style="font-size:.7rem">Fim</small>
        <input type="date" id="auTo" value="${auditFilters.to || localDateKey()}" max="${localDateKey()}">
      </div>
      <select id="auTurno" style="align-self:flex-end"><option value="">Todos os turnos</option>${turnoOpts.map(t => `<option value="${t.id}" ${auditFilters.turno == t.id ? "selected" : ""}>${escape(t.nome)}</option>`).join("")}</select>
      <select id="auMode" style="align-self:flex-end">
        <option value="manobras" ${mode == "manobras" ? "selected" : ""}>Manobras</option>
        <option value="alteracoes" ${mode == "alteracoes" ? "selected" : ""}>Outros Registos</option>
      </select>
      <button id="auFilter" class="secondary" type="button" style="align-self:flex-end">Filtrar</button>
      <button id="auCsv" class="secondary" type="button" style="align-self:flex-end">⬇ CSV</button>
    </div>
    <p class="muted">${rows.length} registo${rows.length === 1 ? "" : "s"} no período.</p>
    ${rows.some(r => r.estimado) ? '<small>* Identificação estimada com os dados disponíveis. O histórico está incompleto.</small>' : ""}
    <div style="max-height:60vh;overflow:auto;border:1px solid var(--line);border-radius:8px">
      <table style="width:100%;border-collapse:collapse;font-size:.82rem">
        <thead style="position:sticky;top:0;background:var(--mast);color:white">
          <tr><th style="padding:8px;text-align:left">Data</th><th style="padding:8px;text-align:left">Registado</th><th style="padding:8px;text-align:left">Nº</th><th style="padding:8px;text-align:left">Manobras e registos</th><th style="padding:8px;text-align:left">Por</th><th style="padding:8px"></th></tr>
        </thead>
        <tbody>
          ${pageRows.map(r => `<tr style="border-top:1px solid var(--line)">
            <td style="padding:6px 8px">${r.data}</td>
            <td style="padding:6px 8px">${r.reg ? (r.late ? `<span style="color:var(--yellow);font-weight:700" title="Registo tardio">${r.reg} ⚠</span>` : r.reg) : "—"}</td>
            <td style="padding:6px 8px">${escape(r.num)}${r.turno ? " · "+escape(r.turno) : ""}${r.estimado ? " *" : ""}</td>
            <td style="padding:6px 8px">${r.descHtml}</td>
            <td style="padding:6px 8px">${escape(r.por)}</td>
            <td style="padding:6px 8px;text-align:center;white-space:nowrap">
              ${r.delId ? `<button class="secondary audit-del" data-i="${r.delId}" type="button" aria-label="Eliminar registo" title="Eliminar registo" style="min-height:0;padding:2px 8px">🗑</button>` : ""}
              ${r.reatId ? `<button class="secondary audit-reat" data-u="${r.reatId}" type="button" aria-label="Reativar operacional" title="Reativar operacional" style="min-height:0;padding:2px 8px">↺</button>` : ""}
            </td>
          </tr>`).join("") || `<tr><td colspan="6" style="padding:14px;text-align:center;color:var(--muted)">Sem registos.</td></tr>`}
        </tbody>
      </table>
    </div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
      <button id="auPrev" class="secondary" type="button" ${auditPage <= 1 ? "disabled" : ""}>Anterior</button>
      <span class="muted">Página ${auditPage} de ${pages}</span>
      <button id="auNext" class="secondary" type="button" ${auditPage >= pages ? "disabled" : ""}>Seguinte</button>
    </div>
    <h2 style="margin-top:26px">Backup</h2>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button id="bkExport" class="primary" type="button">📦 Exportar backup (JSON)</button>
      <button id="bkExportSql" class="primary" type="button">🗄️ Exportar backup (SQL p/ restore)</button>
    </div>
    <p class="muted" style="margin-top:6px">Cópia das oito tabelas da aplicação. Guarda-a em local seguro. O restauro SQL requer uma base vazia com o mesmo esquema e as identidades de autenticação já repostas.</p>`;
};

export const limparRelatorios = () => {
  lastReportHTML = "";
  auditRows = []; auditAlterRows = [];
  auditFilters = { from: "", to: "", turno: "", move: "", num: "", mode: "manobras" };
  state.turnos_cache = [];
};

export const renderCordasAuditoria = async () => {
  const session = state.user;
  auditFilters.from = auditFilters.from || `${monthStr()}-01`;
  auditFilters.to = auditFilters.to || localDateKey();
  try {
    state.turnos_cache = await loadTurnos();
    await Promise.all([loadAuditData(), loadAuditAlterations()]);
    if (session === state.user) renderAuditTable();
  } catch {
    auditRows = []; auditAlterRows = [];
    $("au").innerHTML = repetir("au","Auditoria indisponível.");
  }
};

export const exportCordasAuditCSV = () => {
  const rows = buildAuditCombined(auditFilters.mode || "tudo");
  const L = [["Data", "Registado", "Numero", "Turno", "Identificação", "Descricao", "Por"].map(v => `"${v}"`).join(",")];
  rows.forEach(r => L.push([r.data, r.reg || "", r.num, r.turno, r.estimado == null ? "" : r.estimado ? "Estimada" : "À data", r.descRaw, r.por].map(v => `"${String(v || "").replace(/"/g, '""')}"`).join(",")));
  const blob = new Blob(["\uFEFF" + L.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `auditoria_${auditFilters.from || monthStr()}.csv`;
  a.click(); URL.revokeObjectURL(url);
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

export const applyAuditFilters = async (from, to, turno, move, num) => {
  auditFilters.from = from || auditFilters.from;
  auditFilters.to = to || auditFilters.to;
  auditFilters.turno = turno || "";
  auditFilters.move = move || "";
  auditFilters.num = (num || "").trim();
  auditPage = 1;
  try {
    await Promise.all([loadAuditData(), loadAuditAlterations()]);
    renderAuditTable();
  } catch {
    auditRows = []; auditAlterRows = [];
    $("au").innerHTML = repetir("au","Auditoria indisponível.");
  }
};
export const auditPager = (delta) => { auditPage += delta; renderAuditTable(); };

export const printReport = () => {
  let pa = document.getElementById("printArea");
  if (!pa) { pa = document.createElement("div"); pa.id = "printArea"; document.body.appendChild(pa); }
  pa.innerHTML = lastReportHTML;
  // esconde a preview antes de imprimir (evita duplicar)
  const out = $("rpOut"); const saved = out ? out.style.display : "";
  if (out) out.style.display = "none";
  window.print();
  // restaura depois
  setTimeout(() => { if (out) out.style.display = saved; pa.innerHTML = ""; }, 500);
};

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
  const meus = meu ? state.myRows.map(r=>({...r,user_id:sessao.id})) : [];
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
    return grupo => frequencias(grupo,manobras,rows,ref);
  };
  const titulo = meu ? "A minha instrução" : soTele ? "Prática por posição" :
    ficha ? "Instrução individual" : "Planeamento da instrução";
  montarPainel(node,{titulo,pessoas,estado,ref,manobras,turno,soTele,individual:meu||ficha,
    cursosVisiveis:!soTele && (comando || meu), comAuditoria:comando,
    obterEvolucao:autorizado && !soTele ? obterEvolucao : null,
    obterFrequencias:autorizado ? obterFrequencias : null
  });
}

const TURNOS_COLORS = ["var(--blue)", "var(--green)", "var(--yellow)", "var(--red)"];

const lineChart = (series, labels) => {
  const W = 560, H = 220, P = 30, n = labels.length;
  const x = i => P + i * (W - 2 * P) / Math.max(1, n - 1);
  const y = v => H - P - (v / 100) * (H - 2 * P);
  let grid = "";
  [0, 25, 50, 75, 100].forEach(g => { grid += `<line x1="${P}" y1="${y(g)}" x2="${W-P}" y2="${y(g)}" stroke="var(--line)"/><text x="${P-6}" y="${y(g)+3}" font-size="9" fill="var(--sub)" text-anchor="end">${g}</text>`; });
  const step = Math.ceil(n / 6);
  const xlab = labels.map((l, i) => i % step === 0 ? `<text x="${x(i)}" y="${H-8}" font-size="9" fill="var(--sub)" text-anchor="middle">${l}</text>` : "").join("");
  if (!series.length) return '<p>Sem elegíveis durante o período.</p>';
  const lines = series.map(s => {
    let path = "", circles = "";
    s.values.forEach((v,i) => {
      if (v == null) return;
      path += (s.values[i-1] == null ? "M" : "L") + x(i) + " " + y(v) + " ";
      circles += `<circle cx="${x(i)}" cy="${y(v)}" r="2.4" fill="${s.color}"><title>${escape(s.name)} · ${labels[i]} · ${v}%</title></circle>`;
    });
    return `<path fill="none" stroke="${s.color}" stroke-width="2" d="${path}"/>${circles}`;
  }).join("");
  const legend = series.map(s => `<span style="margin-right:10px"><i style="display:inline-block;width:10px;height:10px;background:${s.color};border-radius:2px"></i> ${escape(s.name)}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${grid}${lines}${xlab}</svg><div style="font-size:.75rem">${legend}</div>`;
};

export const buildCommandReport = async (mode, month, year) => {
  lastReportHTML = "";
  const referencia = hoje(), sessao = state.user;
  const intervalo = periodo(mode,month,year,referencia);
  const [turnos] = await Promise.all([loadTurnos(),loadPeople()]);
  const [hist, treinos] = await Promise.all([
    carregarHistorico(turnos,referencia),fetchAllRegistos(intervalo.fim)
  ]);
  if (!isCordas() || state.user !== sessao) throw new Error("Sessão alterada.");
  const r = relatorio(hist,treinos,intervalo);
  const series = r.series.map((s,i) => ({...s,color:TURNOS_COLORS[i % TURNOS_COLORS.length]}));
  const chefe = state.profile?.nome || state.profile?.numero_operacional || "—";
  const kpi = (l,v) => `<div><strong>${v}</strong><small>${l}</small></div>`;
  const tabela = campo => `<table class="indices" data-quadro="${campo}">
    <thead><tr><th>Turno</th><th>Índice</th><th>Elegíveis</th><th>V</th><th>A</th><th>R</th><th>P</th></tr></thead>
    <tbody>${r.per.map(linha => {
      const m = linha[campo];
      return `<tr><th>${escape(linha.t.nome)}</th><td>${percentagem(m.valor)}</td><td>${m.elegiveis}</td>
        ${["g","y","r","k"].map(c => `<td style="color:${CORES[c].bd}">${m.varp[c]}</td>`).join("")}</tr>`;
    }).join("")}</tbody></table>`;
  const cabecalho = `${formatDate(intervalo.inicio)} a ${formatDate(intervalo.fim)}`;
  lastReportHTML = `<div class="relatorio">
    <div style="background:var(--mast);color:#fff;padding:14px;border-radius:8px">
      <strong>Relatório de Prontidão — Resgate por Cordas</strong><br>
      <small>${cabecalho} · Emitido em ${formatDate(referencia)} · Chefe das Cordas · ${escape(chefe)}</small>
    </div>
    <div class="indicadores">
      ${kpi("Companhia",percentagem(r.geral.valor))}${kpi("Elegíveis",r.geral.elegiveis)}
      ${kpi("Registos no período",r.totalAct)}${kpi("Teleférico",percentagem(r.rt.valor))}
    </div>
    <p>Prontidão em ${formatDate(intervalo.fim)}. ${r.geral.total ? percentagem(100*r.geral.g/r.geral.total) + " das avaliações de manobra a verde." : "Sem elegíveis."} Cada operacional elegível tem o mesmo peso. Externos excluídos. O traço indica que não há elegíveis.</p>
    ${r.estimado ? '<p class="nota-historico">Histórico parcial. Quando falta o histórico de uma ficha, de um turno ou de uma manobra, usa-se a informação disponível. Os valores desses períodos são estimativas.</p>' : ""}
    <section><h3>Prontidão por turno</h3>${tabela("m")}
      <small>V, A, R e P indicam o número de operacionais em verde, amarelo, vermelho e preto, respetivamente.</small>
    </section>
    <section><h3>Prontidão no Teleférico · ${elegiveis(r.rt)}</h3>${tabela("rt")}
      <small>A posição 1 vale 50%. As posições 2, T e VE dividem o restante em partes iguais.</small>
    </section>
    <section><h3>Tendência de prontidão · ${mode === "mensal" ? "12 meses" : "5 anos"}</h3>
      ${lineChart(series, intervalo.cortes.map(c => c.label))}
    </section>
    <section><h3>Manobras com mais operacionais a vermelho ou preto</h3>
    ${r.risk.map(x => `<div style="margin:5px 0">${escape(x.m.nome)} · <strong>${x.bad} de ${x.n}</strong>
      <div style="height:5px;background:var(--line)"><div style="height:5px;width:${100*x.bad/x.n}%;background:var(--red)"></div></div></div>`).join("") || '<p>Sem ocorrências.</p>'}</section>
    <h3>Operacionais com prontidão inferior a 50%</h3>
    <p>${r.risco.map(x => `<span style="display:inline-block;color:${CORES[corIndice(x.valor)].bd};margin:2px 6px">N.º ${escape(x.p.numero_operacional)} · T${escape(x.p.turno_id)} · ${x.pct}%</span>`).join("") || "Nenhum."}</p>
    <section><h3>Atividade no período</h3>
    <p>${r.atividade.map(t => `${escape(t.nome)} · <strong>${t.n}</strong>`).join(" &nbsp; ")} </p>
    <small>Cada posição registada conta uma vez no turno do dia do treino. A análise usa os registos de treino existentes na data de emissão.</small>
    ${r.semVinculo ? `<p>Registos excluídos por falta de vínculo identificável · ${r.semVinculo}</p>` : ""}
    </section><section><h3>Observações</h3>
    <div style="border:1px solid var(--line);border-radius:8px;min-height:60px"></div>
    <p style="margin-top:30px">_____________________________<br>O Chefe das Cordas</p></section>
  </div>`;
  return lastReportHTML;
};

export const loadTelePosData = async () => {
  await loadLatestAll();
  return state.telePosData;
};

export const renderCordasTurnos = async () => {
  state.fichaUser = null;
  const box = $("tu");
  box.innerHTML = skList(3, 60);
  await Promise.all([loadPeople(), loadMoves(), loadLatestAll(), loadSpecialAssignments()]);
  const turnos = await loadTurnos();
  await loadExternos();

  // ====== Validade dos cursos (RU · RA) ======
  const val = [];
  state.people.filter(p => p.ativo && p.role !== "chefe_cordas").forEach(p => {
    if (p.curso_ra) val.push({ p, lab: "RA", d: p.curso_ra });
    if (p.curso_ru && !p.curso_ra) val.push({ p, lab: "RU", d: p.curso_ru }); // RA protege RU
  });
  val.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

  // ====== Externos: RT à vista, resto expandido ======
  const extAll = state.people.filter(p => p.ativo && p.role === "externo" && !p.turno_id);
  const extRT = extAll.filter(p => p.curso_rt);
  const extRest = extAll.filter(p => !p.curso_rt);
    const extCard = (p) => {
    const bd = teleBadge(p);
    return `<button class="ficha-btn" data-u="${p.id}" type="button" style="position:relative;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:40px;padding:5px 2px;border-radius:8px;border:1px solid var(--blue);background:var(--blue-soft);color:var(--navy);font-weight:800;font-size:.85rem;line-height:1">
      <span>${escape(p.numero_operacional || "—")}</span>
      <span style="color:var(--blue);font-size:.78rem;font-weight:700">${escape(extTag(p))}</span>
      ${bd ? `<span style="position:absolute;top:2px;right:4px;color:var(--blue);font-size:.55rem;line-height:1;font-weight:800;letter-spacing:.5px" title="${bd.d}">${bd.t}</span>` : ""}
    </button>`;
  };

  if (state.fichaUser!=null || !isCordas()) return;
  box.innerHTML = `
    <h2>Turnos</h2>
    <div class="pesquisa"><input id="procurarFicha" type="search" inputmode="numeric" autocomplete="off" placeholder="Procurar por número operacional" aria-label="Procurar por número operacional"></div>
    <div id="resultadosFicha" class="hide" aria-live="polite"></div>
    <div id="listaTurnos">
    <div class="lista-turnos-grid">
      ${turnos.map(t => {
        const people = state.people.filter(p => interno(p) && p.turno_id === t.id)
          .sort((a, b) => (a.numero_operacional || "").localeCompare(b.numero_operacional || "", undefined, { numeric: true }));
        const m = metricsForPeople(people);
        return `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--white);box-shadow:var(--shadow-soft);display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap">
          <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:0 0 72px">
            ${ringWithBadge(m.pct, 56, 6, t.nome)}<small>${elegiveis(m)}</small>
          </div>
          <div style="flex:1;min-width:200px;display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px;align-content:start">
            ${people.map(p => {
              const individual = metricsForPeople([p]);
              const cs = CORES[corIndice(individual.valor)] || { bd:"var(--sub)",bg:"var(--white)" };
              const bd = teleBadge(p);
              return `<button class="ficha-btn ficha-turno" data-u="${p.id}" type="button"
                title="Prontidão · ${percentagem(individual.valor)}" style="border-color:${cs.bd};background:${cs.bg};color:${cs.bd}">
                <span>${escape(p.numero_operacional || "—")}</span>
                <small>
                  ${p.role === "chefe_turno" ? '<span class="marca-chefe" title="Chefe de turno">★</span>' : ""}
                  ${percentagem(individual.valor)}
                  ${bd ? `<span class="marca-tele" title="${escape(bd.d)}">${escape(bd.t)}</span>` : ""}
                </small>
              </button>`;
            }).join("") || '<p class="empty">Sem operacionais.</p>'}
          </div>
        </div>`;
      }).join("")}
    </div>

    ${extAll.length ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:22px 0 8px">
      <h3 style="margin:0">Externos</h3>
      ${extRest.length ? `<button id="extToggle" data-total="${extAll.length}" class="secondary" type="button" style="min-height:32px;padding:6px 12px;font-size:.72rem">Mostrar todos (${extAll.length})</button>` : ""}
    </div>
    <div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--white);box-shadow:var(--shadow-soft)">
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:5px">
        ${extRT.map(extCard).join("") || '<p class="empty" style="grid-column:1/-1">Sem externos com RT.</p>'}
      </div>
      ${extRest.length ? `
      <div id="extRest" class="hide" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:5px;margin-top:10px">
        ${extRest.map(extCard).join("")}
      </div>` : ""}
    </div>

    ` : ""}
    ${val.length ? `
    <h3 style="margin:22px 0 8px">Validade dos cursos RU · RA</h3>
    <div style="border:1px solid var(--line);border-top:4px solid var(--navy);border-radius:12px;padding:14px;background:var(--white);box-shadow:var(--shadow-soft)">
      <p style="margin:0 0 10px;font-size:.78rem;color:var(--muted);font-weight:700">
        16 mais antigos · <span style="color:var(--black)">■</span> caducado · <span style="color:var(--red)">■</span> ≤1 ano · <span style="color:var(--yellow)">■</span> ≤2 anos · <span style="color:var(--green)">■</span> &gt;2 anos
      </p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,126px),1fr));gap:6px">
        ${val.slice(0, 16).map(valChip).join("")}
      </div>
    </div>
    ` : ""}

    <details class="novo-op"><summary>Adicionar operacional</summary>
    <div style="border:1px solid var(--line);border-radius:12px;padding:14px;background:var(--white);box-shadow:var(--shadow-soft)">
      <div class="field"><label>Número operacional<input id="opNum" inputmode="numeric" maxlength="4"></label></div>
      <div class="field"><label>Turno</label>
        <div style="display:flex;align-items:center;gap:10px">
          <select id="opTurno" style="flex:1"><option value="">Selecionar turno</option>${turnos.map(t => `<option value="${t.id}">${escape(t.nome)}</option>`).join("")}</select>
          <label style="display:inline-flex;align-items:center;gap:5px;font-size:.74rem;font-weight:700;color:var(--navy);cursor:pointer;white-space:nowrap"><input type="checkbox" id="opExt" style="width:16px;height:16px;min-width:16px;min-height:16px;margin:0;accent-color:var(--red)"> externo</label>
        </div>
      </div>
      <div class="field hide" id="opQuartelWrap"><label>Quartel<input id="opQuartel" type="text" placeholder="Quartel de origem"></label></div>
      <div class="field"><label>E-mail<input id="opEmail" type="email" placeholder="nome.sobrenome@cm-lisboa.pt"></label></div>
      <button id="opAdd" class="primary" type="button">+ Registar operacional</button>
    </div>
    </details>
    </div>
    <div id="tum" class="msg" role="alert"></div>`;
  const pesquisa = $("procurarFicha"), resultados = $("resultadosFicha");
  const membros = [...selecionar(state.people),...extAll];
  pesquisa.value = state.pesquisaFicha || "";
  pesquisa.oninput = () => {
    const termo = pesquisa.value.trim();
    state.pesquisaFicha=termo;
    $("listaTurnos").classList.toggle("hide",!!termo);
    resultados.classList.toggle("hide",!termo);
    if (!termo) { resultados.replaceChildren(); return; }
    const encontrados = membros.filter(p=>String(p.numero_operacional || "").includes(termo));
    resultados.innerHTML = encontrados.map(p=>`<button type="button" class="ficha-btn" data-u="${escape(p.id)}">
      <strong>N.º ${escape(p.numero_operacional)}</strong>
      <span>${p.role==="externo"?"Externo":"T"+escape(p.turno_id)} <b aria-hidden="true">›</b></span></button>`).join("") ||
      '<p class="empty">Nenhum operacional encontrado.</p>';
  };
  pesquisa.oninput();
};

const recDate = (dt) => dt ? (dt.realizado_em || (typeof dt === "string" ? dt : null)) : null;

const renderCursoHistModal = () => {
  const uid = state.fichaCursoUid;
  const tipo = state.fichaCursoKey.replace("curso_", "");
  const hist = ordenaHistorico(state.cursosHist?.get(String(uid))?.filter(h => h.tipo === tipo) || []);
  const ativo = cursoAtivo(hist);
  const semHistorico = !ativo && state.people.some(p => String(p.id) === String(uid) && p["curso_"+tipo]);
  $("cursoHistAtivoData").textContent = ativo ? formatDate(ativo) :
    (semHistorico ? "Ficha com data sem histórico. Confirma o curso inicial." : "— sem data —");
  const col = ativo ? cursoCor(ativo) : { bg: "var(--black-bg)", bd: "var(--sub)" };
  $("cursoHistAtivo").style.background = col.bg;
  $("cursoHistAtivo").style.borderColor = col.bd;
  const validade = validadeCurso(ativo);
  $("cursoHistAtivoEstado").textContent = ativo
    ? (validade.cor === "k" ? "Caducado" : validade.texto) + " · Último dia " + formatDate(validade.fim) : "";
  $("cursoHistAtivoEstado").style.color = col.bd;
  $("cursoHistEdit").disabled = !ativo;
  $("cursoHistDel").disabled = !ativo;
  $("cursoHistList").innerHTML = hist.length
    ? hist.map((h, i) => `<div class="curso-hist-item${i === 0 ? " ativo" : ""}">
        <span>${formatDate(h.data)}${h.nota ? ` · ${escape(h.nota)}` : ""}</span>
        <small>${i === 0 ? "ativa" : (i === hist.length - 1 ? "1.º curso" : "revalidação")}</small>
      </div>`).join("")
    : '<p class="empty">Sem histórico.</p>';
  $("cursoHistAddLabel").textContent = hist.length ? "Nova Revalidação" : "Curso Inicial";
  $("cursoHistAdd").textContent = hist.length ? "+ Adicionar Revalidação" : "+ Registar curso";
  const lim = cursoLimites(uid, tipo, "add");
  const inp = $("cursoHistNovo");
  inp.min = lim.min || "";
  inp.max = lim.max || localDateKey();
  inp.value = "";
};

export const loadCursoHist = async (uid) => {
  if (!state.cursosHist) state.cursosHist = new Map();
  const { data, error } = await fetchAllPages((lo,hi) => db.from("cursos_historico")
    .select("id,tipo,data,nota,criado_em", {count:"exact"})
    .eq("user_id", uid)
    .order("data", { ascending: false }).order("id", { ascending:false }).range(lo,hi));
  if (error) throw error;
  state.cursosHist.set(String(uid), data || []);
};

const cursoDateModal = (current, min, max) => new Promise(resolve => {
  const modal = $("cursoModal"); const input = $("cursoModalInput");
  $("cursoModalTitle").textContent = "Editar data do curso";
  modal.style.zIndex = "1250";
  input.min = min || "";
  input.max = max || localDateKey();
  input.value = current || "";
  const done = (v) => { modal.classList.add("hide"); resolve(v); };
  $("cursoModalOk").onclick = () => done(input.value);
  $("cursoModalClose").onclick = () => done(undefined);
  modal.onclick = (e) => { if (e.target === modal) done(undefined); };
  modal.classList.remove("hide");
  setTimeout(() => input.focus(), 50);
});

export const openCursoHist = async (uid, key) => {
  state.fichaCursoKey = key;
  state.fichaCursoUid = uid;
  const tipo = key.replace("curso_", "");
  const p = state.people.find(x => String(x.id) === String(uid));
  $("cursoHistTitle").textContent = `nº ${p?.numero_operacional || "—"} · Curso ${tipo.toUpperCase()}`;
  $("cursoHistMsg").className = "msg"; $("cursoHistMsg").textContent = "";
  await loadCursoHist(uid);
  renderCursoHistModal();
  $("cursoHistModal").classList.remove("hide");
  $("cursoHistModal").style.zIndex = "1150";
  document.body.style.overflow = "hidden";
};

const cursoLimites = (uid, tipo, modo) =>
  limitesCurso(state.cursosHist?.get(String(uid)) || [], tipo, modo);

export const bindCursoHistModal = () => {
  const close = () => { $("cursoHistModal").classList.add("hide"); document.body.style.overflow = ""; };
  $("cursoHistClose").onclick = close;
  $("cursoHistModal").onclick = (e) => { if (e.target === $("cursoHistModal")) close(); };

  const histDe = (uid, tipo) => ordenaHistorico((state.cursosHist?.get(String(uid)) || []).filter(h => h.tipo === tipo));
  const ativoDe = (uid, tipo) => cursoAtivo(histDe(uid, tipo));

  const validaData = (tipo, data, uid) => {
    const lim = cursoLimites(uid,tipo,"add");
    if (lim.faltaRU) return "Regista primeiro o curso inicial de RU no histórico.";
    if (data > localDateKey()) return "A data não pode ser futura.";
    if (data > lim.max) return "O RU inicial tem de ser anterior ou igual ao primeiro RA ou RT.";
    if (lim.min && data < lim.min) return "Escolhe uma data a partir de " + formatDate(lim.min) + ".";
    return null;
  };

  // ===== Helper: esconde o histórico enquanto corre outra ação (ex.: password) =====
  const withHistClosed = async (fn) => {
    $("cursoHistModal").classList.add("hide");
    document.body.style.overflow = "";
    let result;
    try { result = await fn(); }
    finally {
      // Recarrega a lista e reabre o histórico
    await loadCursoHist(state.fichaCursoUid);
    invalidatePeople();
    if (panelVisible("tu") && state.fichaUser) await renderOperacionalFicha(state.fichaUser);
    else if (panelVisible("tu")) await renderCordasTurnos();
    else if (panelVisible("ov")) await renderOverview();
      renderCursoHistModal();
      $("cursoHistModal").classList.remove("hide");
      $("cursoHistModal").style.zIndex = "1150";
      document.body.style.overflow = "hidden";
    }
    return result;
  };

  $("cursoHistAdd").onclick = async () => {
    const uid = state.fichaCursoUid, tipo = state.fichaCursoKey.replace("curso_", "");
    const data = $("cursoHistNovo").value;
    if (!data) return M("cursoHistMsg", "Escolhe uma data.", "e");
    const err = validaData(tipo, data, uid);
    if (err) return M("cursoHistMsg", err, "e");
    const first = !histDe(uid, tipo).length;
    const saved = await withHistClosed(async () => {
      const ok = await openPasswordConfirm(first ? "Curso Inicial" : "Nova Revalidação",
        `${first ? "Registar Curso Inicial" : "Adicionar Revalidação"} ${tipo.toUpperCase()} = ${formatDate(data)}?`,
        first ? "Registar" : "Adicionar");
      if (!ok) return;
      const { error } = await db.rpc("cid_curso", { p_uid: uid, p_tipo: tipo, p_data: data });
      if (error) { toast(error.message, "err"); return; }
      toast(first ? `Curso ${tipo.toUpperCase()} registado.` : `Curso ${tipo.toUpperCase()} revalidado.`, "ok");
      return true;
    });
    if (saved) M("cursoHistMsg", "Histórico atualizado.", "ok");
  };

  $("cursoHistEdit").onclick = async () => {
    const uid = state.fichaCursoUid, tipo = state.fichaCursoKey.replace("curso_", "");
    const hist = histDe(uid, tipo);
    const atual = cursoAtivo(hist);
    const lim = cursoLimites(uid, tipo, "edit");
    const nova = await cursoDateModal(atual, lim.min, lim.max);
    if (!nova || nova === atual) return;
    if (lim.min && nova < lim.min) return toast(`A data não pode ser anterior a ${formatDate(lim.min)}.`, "err");
    if (lim.max && nova > lim.max) return toast(`A data não pode ser posterior a ${formatDate(lim.max)}.`, "err");
    if (nova > localDateKey()) return toast("A data não pode ser futura.", "err");
    await withHistClosed(async () => {
      const ok = await openPasswordConfirm("Editar data ativa", `Alterar ${tipo.toUpperCase()} de ${formatDate(atual)} para ${formatDate(nova)}?`, "Editar");
      if (!ok) return;
      const { error } = await db.from("cursos_historico").update({ data: nova }).eq("id", hist[0].id).select("id").single();
      if (error) { toast(error.message, "err"); return; }
      toast(`Curso ${tipo.toUpperCase()} atualizado.`, "ok");
    });
  };

  $("cursoHistDel").onclick = async () => {
    const uid = state.fichaCursoUid, tipo = state.fichaCursoKey.replace("curso_", "");
    const hist = histDe(uid, tipo);
    if (!hist.length) return;
    if (tipo === "ru" && hist.length === 1 && (ativoDe(uid, "ra") || ativoDe(uid, "rt")))
      return toast("Mantém o RU inicial enquanto existir RA ou RT.", "err");
    const msg = hist.length > 1
      ? `Eliminar a revalidação de ${formatDate(hist[0].data)}? A data ${formatDate(hist[1].data)} volta a ficar ativa.`
      : `Eliminar a data ${formatDate(hist[0].data)}? O curso ficará sem data.`;
    await withHistClosed(async () => {
      const ok = await openPasswordConfirm("Eliminar revalidação", msg, "Eliminar");
      if (!ok) return;
      const { error } = await db.rpc("cid_curso", { p_uid: uid, p_tipo: tipo, p_del: true });
      if (error) { toast(error.message, "err"); return; }
      toast(hist.length > 1 ? `Revalidação eliminada — ${formatDate(hist[1].data)} volta a ativa.` : "Curso eliminado.", "ok");
    });
  };
};
bindCursoHistModal();

export const renderOperacionalFicha = async (uid) => {
state.fichaUser = uid;
const box = $("tu");
box.innerHTML = skList(3, 60);
await Promise.all([loadPeople(), loadMoves(), loadLatestAll(), loadSpecialAssignments()]);
const turnos = await loadTurnos();
await loadExternos();
const p = state.people.find(x => String(x.id) === String(uid));
if (!p) return renderCordasTurnos();
const teleMove = state.moves.find(m => isSpecialMove(m));
if (teleMove) await loadTelePosData(teleMove.id);
await loadCursoHist(uid);
if (state.fichaUser!==uid || !isCordas()) return;
const nome = nomeFromEmail(p.email) || p.nome || "";
const moves = state.moves.filter(m => !isSpecialMove(m) && !p.so_teleferico);
const rows = moves.map(m => {
  const dt = state.latestAll.get(pairKey(p.id, m.id));
  const [s, dot] = estadoFromRecord(dt);
  const days = daysForRecord(dt);
  const label = !dt || isFutureRecord(dt) ? "—" : diasCurtos(days);
  return `<article class="mini status-${s}"><strong>${escape(m.nome)}</strong><span><i class="dot ${dot}"></i>${label}</span></article>`;
}).join("");
const curso = (label, key, raPreenchido, requerRU) => {
  const hist = state.cursosHist?.get(String(state.fichaUser))?.filter(h => h.tipo === key.replace("curso_", "")) || [];
  const d = cursoAtivo(hist) || p[key];
  const col = cursoCor(d || "1900-01-01").bd;
  const raProtege = label === "RU" && raPreenchido;
  const finalCol = d ? col : "var(--sub)";
  const count = hist.length;
  return `<button type="button" class="curso-btn" data-c="${key}" style="border:1px solid ${finalCol};border-radius:10px;padding:10px 3px;text-align:center;background:var(--white);color:var(--ink);cursor:pointer;min-height:60px;position:relative">
    <strong>${label}</strong>
    ${count > 1 ? `<span style="position:absolute;top:4px;right:6px;font-size:.6rem;font-weight:800;color:var(--muted);background:var(--blue-pale);padding:1px 5px;border-radius:6px">${count}</span>` : ""}
    <div style="font-size:clamp(.79rem,3.8vw,.9rem);color:${finalCol};font-weight:700;margin-top:6px">${d ? formatDate(d) : "— · tocar para definir"}</div>
    ${raProtege ? '<small>RA em destaque na lista</small>' : ""}
    ${requerRU ? '<div style="font-size:.8rem;color:var(--yellow);font-weight:700;margin-top:4px">Requer RU</div>' : ""}
  </button>`;
};
const isExterno = p.role === "externo";
const extAtivo = isExterno && !p.turno_id;
const isTelef = !!teleMove && state.specialAssignments.has(String(p.id));
const rt = dadosRT(p.id);
const teleCol = CORES[rt.cor];
const soTelef = !!p.so_teleferico;
const mi = 'class="secondary" type="button" style="min-height:0;padding:8px 12px;width:100%;text-align:left;justify-content:flex-start;font-size:.82rem;font-weight:700"';
box.innerHTML = `
<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
  <button id="fichaBack" class="secondary" type="button">← Turnos</button>
  <div style="position:relative">
    <button id="fichaMenuBtn" class="secondary" type="button" aria-label="Ações" title="Ações" style="width:44px;height:44px;min-width:44px;min-height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center">${MENU}</button>
    <div id="fichaMenu" class="hide" style="position:absolute;right:0;top:calc(100% + 6px);z-index:1100;min-width:200px;background:var(--white);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow-soft);padding:6px;display:flex;flex-direction:column;gap:4px">
      ${isExterno ? `
        <button id="fichaOrigem" ${mi}>Turno</button>
        <button id="fichaNum" ${mi}>Alterar número</button>
        <button id="fichaLink" ${mi}>Reenviar link</button>
        ${p.turno_id
          ? `<button id="fichaRemoverCID" ${mi}>Remover da CID</button>`
          : `<button id="fichaImport" ${mi}>Importar para a CID</button>`}
        <button id="fichaDesat" class="secondary mi-danger" type="button" style="min-height:0;padding:8px 12px;width:100%;text-align:left;justify-content:flex-start;font-size:.82rem;font-weight:700">Desativar</button>
      ` : `
        <button id="fichaTurno" ${mi}>Trocar de turno</button>
        <button id="fichaNum" ${mi}>Alterar número</button>
        <button id="fichaLink" ${mi}>Reenviar link</button>
        ${isCordas() && p.role === "operacional"
          ? `<button id="fichaChief" ${mi}>★ Chefe de turno</button>`
          : ""}
        <button id="fichaExt" ${mi}>Tornar externo</button>
        <button id="fichaDesat" class="secondary mi-danger" type="button" style="min-height:0;padding:8px 12px;width:100%;text-align:left;justify-content:flex-start;font-size:.82rem;font-weight:700">Desativar</button>
      `}
    </div>
  </div>
</div>
<div style="display:flex;align-items:center;gap:12px;margin:12px 0;flex-wrap:wrap">
  <h2 style="margin:0">${escape(p.numero_operacional || "—")}${nome ? " · " + escape(nome) : ""} ${starGold(p)} ${starGestor(p)} <small>· ${escape((turnos.find(t => t.id === p.turno_id) || {}).nome || (isExterno ? (p.quartel || "Externo") + (p.turno_origem ? " · " + p.turno_origem : "") : ""))}</small></h2>
  ${!isExterno ? `
    <div style="display:flex;gap:10px;margin-left:auto;flex-wrap:wrap">
      <label style="display:inline-flex;align-items:center;gap:5px;font-size:.74rem;font-weight:700;color:var(--navy);cursor:pointer;white-space:nowrap">
        <input type="checkbox" class="ficha-telef-check" ${isTelef ? "checked" : ""} disabled style="width:16px;height:16px;min-width:16px;min-height:16px;margin:0;accent-color:var(--red)">
        Resgatador teleférico (auto c/ RT)
      </label>
      <label style="display:inline-flex;align-items:center;gap:5px;font-size:.74rem;font-weight:700;color:var(--navy);cursor:pointer;white-space:nowrap">
        <input type="checkbox" class="ficha-only-t-check" ${soTelef ? "checked" : ""}${isTelef ? "" : " disabled"} style="width:16px;height:16px;min-width:16px;min-height:16px;margin:0;accent-color:var(--red);cursor:pointer">
        Só teleférico
      </label>
    </div>
  ` : ""}
</div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px">
  ${ curso("RA", "curso_ra", !!p.curso_ra, !p.curso_ru && !p.curso_ra)
  + curso("RU", "curso_ru", !!p.curso_ra, false)
  + curso("RT", "curso_rt", !!p.curso_ra, !p.curso_ru && !p.curso_rt)}
</div>
${interno(p) ? `<strong>Prontidão geral · ${percentagem(metricsForPeople([p]).valor)}</strong>` : ""}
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

export const renderTeam = async () => {
  const token = ++tokens.team;
  const atualizar = state.movesDirty || state.peopleDirty || state.allDirty || !state.allLoaded;
  if (atualizar) {
    $("planoEquipa").replaceChildren();
    $("teams").innerHTML = skTeam();
    resumoProntidao(false,null);
    $("teamReadiness").textContent = "A atualizar…";
  }
  try {
    if (atualizar) await Promise.all([loadMoves(),loadPeople(),loadLatestAll()]);
    if (token !== tokens.team) return;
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
export const refreshManage = async (inicio=false) => {
  if (!isChief() && !state.profile?.gestor) return false;
  const sessao = state.user, token = ++tokens.manage;
  if (inicio) {
    M("gm","");
    $("users").innerHTML=skList();
    $("indicesEfetivo").replaceChildren();
    $("efetivoTotal").textContent="";
    $("ordemEfetivo").disabled=true;
    $("consulta").inert=true;
    resetFind();
    $("batchSubmit").disabled=true;
  }
  try {
    await refreshManageData();
    if (sessao!==state.user || token!==tokens.manage) return false;
    if ($("gm").querySelector("[data-repetir-painel]")) M("gm","");
    renderBatch();
    renderFindFilters(inicio);
    $("consulta").inert=false;
    if (inicio && panelVisible("manage") && !$("consulta").classList.contains("hide")) $("findUser").focus();
    renderUsers();
    renderMovesList();
    if (!inicio && state.find.status !== "idle") await loadFind(state.find.page, false);
    return true;
  } catch {
    if (sessao!==state.user || token!==tokens.manage) return false;
    $("users").replaceChildren();
    $("indicesEfetivo").replaceChildren();
    $("efetivoTotal").textContent="";
    $("ordemEfetivo").disabled=true;
    $("consulta").inert=true;
    // Um erro de leitura não apaga uma seleção iniciada durante esta sessão.
    $("batchSubmit").disabled=true;
    $("gm").className = "msg e";
    $("gm").innerHTML = repetir("manage","Não foi possível carregar a gestão.");
    return false;
  }
};

const renderBatch = () => {
  const selecionados = selecaoLote();
  const batchMoves = [...state.moves].sort(byName);
  $("batchUsers").innerHTML = state.people.filter(interno).map(p =>
    `<label class="batch-choice"><input class="batch-user" type="checkbox" value="${p.id}"><strong>${escape(p.numero_operacional || "—")}</strong>${p.so_teleferico ? '<small>Só Teleférico</small>' : ""}</label>`
  ).join("") || '<p class="empty">Sem operacionais.</p>';
  $("batchMoves").innerHTML = porArea(batchMoves,m =>
    `<label class="batch-choice"><input class="batch-move" type="checkbox" value="${m.id}"><strong>${escape(m.nome)}</strong></label>`
  ) || '<p class="empty">Sem manobras.</p>';
  for (const [classe,lista] of [["batch-user",selecionados.pessoas],["batch-move",selecionados.manobras]]) {
    for (const item of $("cf").querySelectorAll("."+classe)) item.checked=lista.includes(item.value);
  }
  syncBatch();
};

export const selecaoLote = () => {
  const ids = cl => [...$("cf").querySelectorAll(cl+":checked")].map(x=>x.value);
  const pessoas = ids(".batch-user"), manobras = ids(".batch-move");
  return { pessoas, manobras, lote:prepararLote(state.people,state.moves,pessoas,manobras) };
};

export const syncBatch = () => {
  const { pessoas,manobras,lote } = selecaoLote();
  const n = pessoas.length, m = manobras.length, total = lote.pares.length;
  const pessoasTotal = $("batchUsers").querySelectorAll("input").length;
  $("batchUsersCount").textContent = n+" / "+pessoasTotal;
  $("batchMovesCount").textContent = m+" / "+$("batchMoves").querySelectorAll("input").length;
  $("loteUsers").disabled = !pessoasTotal;
  $("loteUsers").textContent = n ? "Limpar" : "Todos";
  $("loteUsers").setAttribute("aria-label",n?"Limpar operacionais":"Selecionar todos os operacionais");
  $("loteMoves").disabled = !m;
  $("loteMoves").setAttribute("aria-label","Limpar manobras");
  $("lotePessoas").textContent = n;
  $("loteManobras").textContent = m;
  $("lotePessoas").nextElementSibling.textContent = n===1 ? "Operacional" : "Operacionais";
  $("loteManobras").nextElementSibling.textContent = m===1 ? "Manobra" : "Manobras";
  const btn = $("batchSubmit"), nota = $("batchPreview");
  const hoje = localDateKey(), personalizada = $("customDateToggle").checked;
  const dia = personalizada ? $("customDate").value : hoje;
  $("diaDoLote").textContent = personalizada ? "Data do registo" : "Hoje · "+formatDate(hoje);
  $("customDateToggle").nextElementSibling.textContent = personalizada ? "Usar hoje" : "Alterar";
  $("customDateToggle").setAttribute("aria-label", personalizada ? "Usar hoje" : "Alterar data do registo");
  const aviso = excecoes(lote);
  nota.classList.toggle("hide",!(aviso || lote.alterado || personalizada));
  nota.classList.toggle("aviso",!!aviso || lote.alterado);
  nota.textContent = [personalizada ? (dia ? formatDate(dia) : "Escolhe a data") : "",
    aviso ? "Excluídos · "+aviso : "",lote.alterado ? "Seleção desatualizada. Revê o lote." : ""].filter(Boolean).join(" · ");
  const resumo = $("loteResumo");
  resumo.replaceChildren();
  for (const [seletor,titulo] of [[".batch-user","Operacionais"],[".batch-move","Manobras"]]) {
    const lista = [...$("cf").querySelectorAll(seletor+":checked")].map(x=>x.nextElementSibling.textContent);
    if (!lista.length) continue;
    const linha = document.createElement("p"), descricao = document.createElement("strong");
    descricao.textContent = titulo;
    linha.append(descricao,lista.join(seletor === ".batch-user" ? ", " : " · "));
    resumo.append(linha);
  }
  if (!n && !m) resumo.textContent="Seleciona os operacionais e as manobras para preparar o lote.";
  if (btn.classList.contains("busy")) return;
  btn.disabled = !!$("gm").querySelector("[data-repetir-painel]") || !total || lote.alterado || !dia || dia>hoje;
  btn.textContent = total ? "Rever "+contagem(total) : n&&m ? "Sem pares aplicáveis" : n ? "Faltam manobras" : m ? "Falta o efetivo" : "Rever lote";
};

const renderMovesList = () => {
  $("moves").innerHTML = porArea([...state.moves].sort(byName),m => {
    if (isSpecialMove(m)) {
      return `<div class="row move-special"><button class="move-toggle" type="button"><strong>${escape(m.nome)}</strong><small>Operacionais de teleférico</small></button><div class="move-assign hide">${renderTelefericoAssignments()}</div></div>`;
    }
    return `<div class="row"><strong>${escape(m.nome)}</strong></div>`;
  }) || '<p class="empty">Sem manobras.</p>';
};

const renderTelefericoAssignments = () => {
  if (!state.specialMove) return "";
  if (!state.people.length) return '<p class="empty">Sem operacionais.</p>';
  return `<div class="assign-list">` + state.people.filter(p => p.ativo !== false).map(p => {
    const uid = String(p.id);
    const isT = state.specialAssignments.has(uid);
    return `<div class="assign-item" style="justify-content:space-between">` +
      `<label style="display:flex;align-items:center;gap:6px;min-width:0"><input type="checkbox" class="telef-check" data-u="${uid}" ${isT ? "checked" : ""} disabled title="Automático: tem curso RT"><span>${escape(p.numero_operacional || p.nome || "—")}</span></label>` +
      `<label style="display:flex;align-items:center;gap:5px;font-size:.68rem;color:var(--muted);white-space:nowrap"><input type="checkbox" class="only-t-check" data-u="${uid}" ${p.so_teleferico ? "checked" : ""}${isT ? "" : " disabled"}> só teleférico</label>` +
      `</div>`;
  }).join("") + `</div>`;
};

export const syncCustomDate = () => {
  const on = $("customDateToggle").checked;
  $("customDateWrap").classList.toggle("hide", !on);
  $("customDate").required = on;
  if (on && $("customDate").value > localDateKey()) $("customDate").value = localDateKey();
};

const starGold = (p) => p.role === "chefe_turno" ? `<span style="display:inline-flex;color:var(--yellow);font-size:1rem;line-height:1" title="Chefe de turno">★</span>` : "";
const starGestor = (p) => {
  if (p.role !== "operacional" || p.ativo === false) return "";
  if (!isChefeTurno() || state.profile?.turno_id !== p.turno_id || p.id === state.user.id) return "";
  const filled = !!p.gestor;
  const color = filled ? "var(--red)" : "var(--sub)";
  const title = filled ? "Tem acesso à Gestão — tocar para retirar" : "Sem acesso à Gestão — tocar para dar";
  return `<span class="user-star" data-u="${p.id}" style="display:inline-flex;cursor:pointer;color:${color};font-size:1.05rem;line-height:1;padding:0 2px" title="${title}">${filled ? "★" : "☆"}</span>`;
};

// Usa as mesmas médias por pessoa da Equipa, também para a ordenação.
const ordemNumero = (a,b) => String(a.numero_operacional||"").localeCompare(String(b.numero_operacional||""),"pt",{numeric:true});

export const renderUsers = () => {
  const container = $("users"), ordem = $("ordemEfetivo").value;
  const abertos = new Set([...container.querySelectorAll(".g-pessoa[open]")].map(el=>el.dataset.pessoa));
  const ativos = state.people.filter(p => p.ativo !== false);
  const cordas = state.moves.filter(m => !isSpecialMove(m)), tele = state.moves.filter(isSpecialMove);
  const geral = metricsForPeople(ativos);
  const valores = new Map(geral.individuais.map(({p,valor})=>[p.id,valor]));
  $("indicesEfetivo").innerHTML = [["Geral",geral],["Cordas",metricsForPeople(ativos,cordas)],["Teleférico",metricsForPeople(ativos,tele)]]
    .map(([titulo,indice])=>`<div><span>${titulo}</span><strong>${percentagem(indice.valor)}</strong>
      ${barraProntidao(indice.valor)}<small>${indice.elegiveis} ${indice.elegiveis===1?"elegível":"elegíveis"}</small></div>`).join("");
  $("efetivoTotal").textContent=ativos.length;
  $("ordemEfetivo").disabled=ativos.length<2;
  ativos.sort((a,b)=>{
    const x=valores.get(a.id), y=valores.get(b.id);
    if (ordem==="numero" || x===y) return ordemNumero(a,b);
    if (x==null || y==null) return x==null ? 1 : -1;
    return ordem==="menor" ? x-y : y-x;
  });
  container.innerHTML = ativos.map(p => {
    const nome = nomeFromEmail(p.email) || p.nome || "";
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
    const chefe = isChefeTurno() && p.id!==state.user.id && p.role==="operacional" && state.profile.turno_id===p.turno_id;
    return `<details class="surface g-pessoa" data-pessoa="${p.id}" ${abertos.has(String(p.id))?"open":""}>
      <summary><span class="g-numero">${num}</span>
      <span class="g-identidade"><strong>${escape(nome || papel)}</strong>${nome?`<small>${papel}</small>`:""}${p.so_teleferico?"<small>Só Teleférico</small>":""}</span>
      ${barraProntidao(valor)}<strong class="g-pct" aria-label="Prontidão ${percentagem(valor)}">${percentagem(valor)}</strong></summary>
      <div class="g-detalhe">
        <div class="g-acoes">
          <button type="button" class="secondary" data-historico="${p.id}">Ver registos</button>
          ${chefe?`<button type="button" class="secondary g-gerir" aria-expanded="false" aria-controls="acesso-${p.id}">Gerir acesso</button>`:""}
        </div>
        ${chefe?`<div id="acesso-${p.id}" class="g-acoes g-acesso hide">
          <button type="button" class="secondary user-star" data-u="${p.id}">${p.gestor?"Retirar acesso à Gestão":"Dar acesso à Gestão"}</button>
          <button type="button" class="g-perigo del" data-u="${p.id}">${POWER}Desativar</button>
        </div>`:""}
        ${praticas?`<h4>Resgate com cordas <span>${percentagem(metricsForPeople([p],cordas).valor)}</span></h4><div class="g-praticas">${praticas}</div>`:""}
        ${rt?`<h4>Teleférico</h4><p>${resumoRT(dadosRT(p.id))}</p><div class="g-posicoes">${telePosChips(p.id)}</div>`:""}
        ${!rt&&!praticas?'<p class="empty">Sem manobras atribuídas.</p>':""}
      </div>
    </details>`;
  }).join("") || '<p class="empty">Sem operacionais.</p>';
};

export const setTelefericoAssignment = async (userId, checked, checkbox) => {
  // Obsoleto: a atribuição ao teleférico é automática pelo curso RT.
  await loadSpecialAssignments(true);
  if (checkbox) checkbox.checked = state.specialAssignments.has(String(userId));
  if (panelVisible("manage")) renderUsers();
  if (panelVisible("team")) renderTeam();
  if (panelVisible("reg")) renderMine();
};

export const setTelePosicao = async (userId, pos, sel) => {
  const uid = String(userId); sel.disabled = true;
  try {
    const { error } = await db.from("profiles").update({ tele_posicao: pos }).eq("id", uid).select("id").single();
    if (error) throw error;
    const p = state.people.find(p => String(p.id) === uid); if (p) p.tele_posicao = pos;
    toast(pos ? `Posição ${pos} atribuída.` : "Posição removida.", "ok");
  } catch (_) { M("gm", "Erro ao atualizar posição."); }
  finally { sel.disabled = false; }
};

export const setOnlyTeleferico = async (userId, checked, checkbox) => {
  const uid = String(userId);
  checkbox.disabled = true;
  try {
    const { error } = await db.from("profiles").update({ so_teleferico: checked }).eq("id", uid).select("id").single();
    if (error) throw error;
    const p = state.people.find(p => String(p.id) === uid);
    if (p) p.so_teleferico = checked;
    if (panelVisible("manage")) renderUsers();
    if (panelVisible("team")) renderTeam();
    if (panelVisible("reg")) renderMine();
    toast(checked ? "Marcado como só teleférico." : "Marca removida.", "ok");
  } catch (_) {
    M("gm", "Erro ao atualizar \"só teleférico\".");
    checkbox.checked = !checked;
  } finally { checkbox.disabled = false; }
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
