import { podeTreinar, membroCID, emCordas } from "./prontidao.js";
import { formatDate, isSpecialMove } from "./utils.js";
import { nomePosicao } from "./instrucao.js";

export function situacaoHoje(manobra, rows, data) {
  const posicoes = new Set(rows.filter(r => String(r.manobra_id) === String(manobra.id) &&
    r.realizado_em === data).map(r=>r.posicao));
  if (!isSpecialMove(manobra)) return { feito:posicoes.size>0, posicoes:[], n:Number(posicoes.size>0) };
  const feitas = [1,2,3,4].filter(i=>posicoes.has(i));
  return { feito:feitas.length===4, posicoes:feitas, n:feitas.length };
}

// A pré-visualização e a confirmação consultam a mesma regra de aplicabilidade.
export function prepararLote(pessoas,manobras,idsP,idsM) {
  const porId = (lista,ids) => {
    const chaves = new Set(ids.map(String));
    return lista.filter(x => chaves.has(String(x.id)));
  };
  const pessoasAtivas = porId(pessoas.filter(membroCID),idsP);
  const ativas = porId(manobras.filter(m=>m.ativo!==false),idsM);
  const alterado = pessoasAtivas.length !== idsP.length || ativas.length !== idsM.length;
  const pares = [];
  let semRT=0;
  const pontuais=new Set();
  for (const p of pessoasAtivas) for (const m of ativas) {
    if (!podeTreinar(p,m)) { semRT++; continue; }
    pares.push({p,m});
    if(!isSpecialMove(m)&&!emCordas(p)) pontuais.add(p.id);
  }
  return { pares, semRT, pontuais:pontuais.size, alterado };
}

export const contagem = n => `${n} registo${n===1?"":"s"}`;
export function excecoes(lote) {
  return lote.semRT ? `Fora do dispositivo · ${lote.semRT}` : "";
}

export const avisoPontuais=lote=>lote.pontuais
  ? `Cordas · ${lote.pontuais} ${lote.pontuais===1?"operacional fora da equipa":"operacionais fora da equipa"}. O treino fica no histórico sem alterar a prontidão.` : "";

export function resumoLote(lote, data) {
  const grupos = new Map();
  for (const {p,m,posicao} of lote.pares) {
    if (!grupos.has(m.id)) grupos.set(m.id,{nome:m.nome,numeros:[]});
    const pos = posicao ? " ("+nomePosicao(posicao)+")" : "";
    grupos.get(m.id).numeros.push((p.numero_operacional || p.nome || "—")+pos);
  }
  const linhas = [...grupos.values()].map(g=>g.nome+" · "+g.numeros.join(", "));
  const aviso = excecoes(lote);
  return [formatDate(data)+" · "+contagem(lote.pares.length),...linhas,avisoPontuais(lote),
    aviso ? "Excluídos do lote\n"+aviso : "", "Os duplicados serão ignorados."].filter(Boolean).join("\n\n");
}
