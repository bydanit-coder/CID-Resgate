import { podeTreinar, membroCID, emCordas } from "./prontidao.js";
import { formatDate, isSpecialMove } from "./utils.js";
import { noFiltroLote } from "./efetivo.js";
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

// As posições são explícitas antes de confirmar. Aceita várias posições por ficha,
// mas não regista implicitamente posições ou elementos fora do dispositivo.
export function prepararLotePosicoes(pessoas,manobras,selecoes) {
  const ops=new Map(pessoas.filter(membroCID).map(p=>[String(p.id),p]));
  const tele=manobras.filter(m=>m.ativo!==false&&isSpecialMove(m));
  const pares=[];
  let alterado=tele.length!==1,semRT=0;
  for(const [id,posicoes] of selecoes) {
    const p=ops.get(String(id));
    if(!p||!Array.isArray(posicoes)||!posicoes.length||new Set(posicoes).size!==posicoes.length||posicoes.some(n=>![1,2,3,4].includes(n))){
      alterado=true;continue;
    }
    const m=tele[0];
    if(!m)continue;
    if(!podeTreinar(p,m)){semRT+=posicoes.length;alterado=true;continue;}
    for(const posicao of posicoes)pares.push({p,m,posicao});
  }
  return {pares:alterado?[]:pares,semRT,pontuais:0,alterado,teleferico:true};
}

export const posicoesLote=Object.freeze([[1,"Resgatador 1"],[2,"Resgatador 2"],[3,"Terra"],[4,"VE"]]);
export function prepararLoteModo(pessoas,manobras,idsP,idsM,modo){
  if(modo==="teleferico"){
    const posicoes=idsM.map(Number);
    if(!idsP.length||!posicoes.length)return {pares:[],semRT:0,pontuais:0,alterado:false,teleferico:true};
    if(new Set(idsP.map(String)).size!==idsP.length)return {pares:[],semRT:0,pontuais:0,alterado:true,teleferico:true};
    return prepararLotePosicoes(pessoas,manobras,new Map(idsP.map(id=>[id,posicoes])));
  }
  return prepararLote(pessoas.filter(p=>noFiltroLote(p,"equipa")||noFiltroLote(p,"todos")),manobras.filter(m=>!isSpecialMove(m)),idsP,idsM);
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
    const pos = posicao ? " ("+(lote.teleferico?posicoesLote.find(([n])=>n===posicao)?.[1]:nomePosicao(posicao))+")" : "";
    grupos.get(m.id).numeros.push((p.numero_operacional || p.nome || "—")+pos);
  }
  const linhas = [...grupos.values()].map(g=>g.nome+" · "+g.numeros.join(", "));
  const aviso = excecoes(lote);
  return [formatDate(data)+" · "+contagem(lote.pares.length),...linhas,avisoPontuais(lote),
    aviso ? "Excluídos do registo\n"+aviso : "", "Os duplicados serão ignorados."].filter(Boolean).join("\n\n");
}
