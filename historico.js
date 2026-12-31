import { prazos, JANELA } from "./instrucao.js";
import { hoje, iso } from "./datas.js";
import { isSpecialMove } from "./utils.js";
import { criarEstado, acumular, membroCID, interno, prontidao, aplicavel, resultado, media, posicoes, teleferico } from "./prontidao.js";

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

// O efetivo é o de cada data de corte. A atividade segue o turno do dia do treino.
export function relatorio(hist, registos, periodo, turno="") {
  const { inicio, fim, cortes } = periodo;
  const inclui = id => !turno || String(id)===String(turno);
  const regs = registos.filter(r => r.realizado_em <= fim)
    .sort((a,b) => a.realizado_em.localeCompare(b.realizado_em));
  const estado = criarEstado(), series = new Map(), evolucao=[];
  let i=0, ultimo;
  for (const [coluna,{key}] of cortes.entries()) {
    while (i < regs.length && regs[i].realizado_em <= key) acumular(estado,regs[i++],key);
    const base=hist.composicao(key);
    const turnos=base.turnos.filter(t=>inclui(t.id));
    const people=base.people.filter(p=>inclui(p.turno_id));
    const moves=base.moves;
    const geral=prontidao(people,moves,estado,key);
    evolucao.push({key,pct:geral.pct,estimado:base.estimado});
    const per=turnos.map(t=>{
      const pessoas=people.filter(p=>p.turno_id===t.id);
      const m=prontidao(pessoas,moves,estado,key);
      if (!series.has(t.id)) series.set(t.id,{name:t.nome,values:cortes.map(()=>null)});
      const serie=series.get(t.id);
      serie.name=t.nome;
      serie.values[coluna]=m.pct;
      return { t,m,pessoas };
    });
    ultimo={turnos,people,moves,geral,per,estimado:base.estimado};
  }
  const { people,moves,per,turnos,geral }=ultimo;
  const tele=moves.filter(isSpecialMove), cordas=moves.filter(m=>!isSpecialMove(m));
  for (const linha of per) {
    linha.rt=prontidao(linha.pessoas,tele,estado,fim);
    linha.rc=prontidao(linha.pessoas,cordas,estado,fim);
  }
  const rt=prontidao(people,tele,estado,fim), rc=prontidao(people,cordas,estado,fim);
  const risco=geral.individuais.filter(x=>x.pct<50).sort((a,b)=>a.valor-b.valor);
  const manobras=cordas.map(m=>{
    const aptos=people.filter(p=>aplicavel(p,m));
    const praticas=aptos.map(p=>resultado(p,m,estado,fim));
    const sem=praticas.filter(x=>!x.data).length;
    const bad=praticas.filter(x=>x.cor==="r"||x.cor==="k").length;
    return {m,bad,sem,n:aptos.length,valor:media(praticas.map(x=>x.valor))};
  }).sort((a,b)=>b.bad-a.bad || b.sem-a.sem || a.m.nome.localeCompare(b.m.nome,"pt"));
  const praticasRT=rt.individuais.map(({p})=>({p,pos:teleferico(p.id,estado.telePosData,fim).pos}));
  const posicoesRT=posicoes.map((n,i)=>{
    const itens=praticasRT.map(({p,pos})=>({p,pratica:pos[i]}));
    return {n,total:itens.length,sem:itens.filter(x=>!x.pratica.data).map(x=>x.p),
      antigas:itens.filter(x=>x.pratica.data && ["r","k"].includes(x.pratica.cor)).length};
  });

  const grupo=nome=>({nome,n:0,participantes:new Set(),dias:new Set()});
  const atividade=new Map(turnos.map(t=>[t.id,grupo(t.nome)])), total=grupo("");
  let semVinculo=0, atividadeEstimada=false;
  for (const r of regs) {
    if (r.realizado_em<inicio) continue;
    const pessoa=hist.consultar("profiles",r.user_id,r.realizado_em);
    if (!pessoa.valor) {semVinculo++;continue;}
    const id=pessoa.valor.turno_id;
    if (!membroCID(pessoa.valor)||!inclui(id)) continue;
    atividadeEstimada ||= pessoa.estimado;
    if (!atividade.has(id)) {
      const t=hist.consultar("turnos",id,r.realizado_em);
      atividadeEstimada ||= t.estimado;
      atividade.set(id,grupo(t.valor?.nome||"T"+id));
    }
    for (const alvo of [atividade.get(id),total]) {
      alvo.n++;
      alvo.participantes.add(String(r.user_id));
      alvo.dias.add(r.realizado_em);
    }
  }
  const contar=g=>({nome:g.nome,n:g.n,dias:g.dias.size,participantes:g.participantes.size});
  const semTreino=geral.individuais.map(x=>x.p).filter(p=>!total.participantes.has(String(p.id)));
  const [ano,mes,dia]=fim.split("-").map(Number);
  const ate=iso(ano,mes,dia+JANELA);
  const cursos=prazos(people,fim).filter(c=>c.fim && c.fim<=ate)
    .map(c=>({...c,tipo:c.tipo.toUpperCase(),caducado:c.dias<0}));
  return {geral,rt,rc,per,risco,manobras,posicoesRT,cursos,ate,semTreino,
    atividade:[...atividade.values()].map(contar),semVinculo,totalAct:total.n,atividadeTotal:contar(total),
    evolucao,series:[...series.values()].filter(s=>s.values.some(v=>v!=null)),
    estimado:atividadeEstimada || evolucao.some(x=>x.estimado),atividadeEstimada,fechoEstimado:ultimo.estimado};
}
