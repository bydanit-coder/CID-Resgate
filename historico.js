import { hoje } from "./datas.js";
import { isSpecialMove } from "./utils.js";
import { criarEstado, acumular, interno, prontidao, aplicavel, resultado } from "./prontidao.js";

// Um registo de treino tem dia, sem hora. Vale a composição no fim desse dia em Lisboa.
// A falta de uma cadeia auditável é assinalada, sem inventar uma data de transferência.
export function historico({ people, moves, turnos, eventos, referencia = hoje() }) {
  const indice = {};
  for (const [tabela,linhas] of Object.entries({ profiles:people, manobras:moves, turnos })) {
    indice[tabela] = new Map(linhas.map(obj => [String(obj.id),{ atual:obj, eventos:[] }]));
  }
  for (const e of eventos) {
    const mapa = indice[e.tabela];
    if (!mapa) continue;
    const id = String(e.registo_id || e.dados_novos?.id || e.dados_antigos?.id);
    if (!mapa.has(id)) mapa.set(id,{ atual:null, eventos:[] });
    mapa.get(id).eventos.push({ ...e, data:hoje(new Date(e.criado_em)) });
  }
  for (const mapa of Object.values(indice)) for (const item of mapa.values()) {
    item.eventos.sort((a,b) => Date.parse(a.criado_em) - Date.parse(b.criado_em) || a.id-b.id);
  }

  function consultar(tabela, id, data) {
    const item = indice[tabela].get(String(id));
    if (!item) return { valor:null, estimado:true };
    if (data === referencia) return { valor:item.atual, estimado:false };
    const eventos = item.eventos;
    // Primeiro evento posterior ao dia de corte.
    let a=0, b=eventos.length;
    while (a<b) {
      const i = (a+b) >>> 1;
      if (eventos[i].data <= data) a=i+1;
      else b=i;
    }
    const anterior = eventos[a-1], seguinte = eventos[a];
    if (anterior?.operacao === "DELETE" || (!anterior && seguinte?.operacao === "INSERT"))
      return { valor:null, estimado:false };
    const valor = anterior?.dados_novos || seguinte?.dados_antigos;
    if (valor) return { valor, estimado:!anterior };
    if (tabela === "profiles" && item.atual?.criada_em && hoje(new Date(item.atual.criada_em)) > data)
      return { valor:null, estimado:false };
    return { valor:item.atual, estimado:true };
  }

  function composicao(data) {
    let estimado = false;
    function listar(tabela) {
      const linhas = [];
      for (const id of indice[tabela].keys()) {
        const r = consultar(tabela,id,data);
        if (r.estimado) estimado = true;
        if (r.valor) linhas.push(r.valor);
      }
      return linhas;
    }
    const turnos = listar("turnos");
    const ids = new Set(turnos.map(t => t.id));
    const people = listar("profiles").filter(p => interno(p) && ids.has(p.turno_id));
    const moves = listar("manobras").filter(m => m.ativo !== false);
    return { turnos, people, moves, estimado };
  }
  return { consultar, composicao };
}

export function relatorio(hist, registos, periodo) {
  const { inicio, fim, cortes } = periodo;
  const regs = registos.filter(r => r.realizado_em <= fim)
    .sort((a,b) => a.realizado_em.localeCompare(b.realizado_em));
  const estado = criarEstado();
  let i=0, estimado=false;
  const series = new Map();
  let ultimo;
  for (const [coluna,corte] of cortes.entries()) {
    const { key } = corte;
    while (i < regs.length && regs[i].realizado_em <= key) acumular(estado,regs[i++],key);
    const base = hist.composicao(key);
    estimado ||= base.estimado;
    const tele = base.moves.filter(isSpecialMove);
    const per = base.turnos.map(t => {
      const pessoas = base.people.filter(p => p.turno_id === t.id);
      const m = prontidao(pessoas,base.moves,estado,key);
      const rt = prontidao(pessoas,tele,estado,key);
      if (!series.has(t.id)) series.set(t.id,{ name:t.nome, values:cortes.map(() => null) });
      const serie = series.get(t.id);
      serie.name = t.nome;
      serie.values[coluna] = m.pct;
      return { t, m, rt };
    });
    ultimo = { ...base, per };
  }
  const { people, moves, per, turnos } = ultimo;
  const geral = prontidao(people,moves,estado,fim);
  const rt = prontidao(people,moves.filter(isSpecialMove),estado,fim);
  const risco = geral.individuais.filter(x => x.pct < 50).sort((a,b) => a.valor-b.valor);
  const risk = moves.map(m => {
    const elegiveis = people.filter(p => aplicavel(p,m));
    const bad = elegiveis.filter(p => ["r","k"].includes(resultado(p,m,estado,fim).cor)).length;
    return { m, bad, n:elegiveis.length };
  }).filter(x => x.bad).sort((a,b) => b.bad-a.bad).slice(0,5);

  const atividade = new Map(turnos.map(t => [t.id,{ nome:t.nome, n:0 }]));
  let semVinculo=0, totalAct=0;
  for (const r of regs) {
    if (r.realizado_em < inicio) continue;
    const pessoa = hist.consultar("profiles",r.user_id,r.realizado_em);
    estimado ||= pessoa.estimado;
    if (!pessoa.valor) { semVinculo++; continue; }
    if (!interno(pessoa.valor)) continue;
    const id = pessoa.valor.turno_id;
    if (!atividade.has(id)) {
      const t = hist.consultar("turnos",id,r.realizado_em);
      atividade.set(id,{ nome:t.valor?.nome || "T"+id, n:0 });
    }
    atividade.get(id).n++;
    totalAct++;
  }
  return { geral, rt, per, risco, risk, atividade:[...atividade.values()], semVinculo, totalAct,
    series:[...series.values()].filter(s => s.values.some(v => v != null)), estimado };
}
