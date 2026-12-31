// O catálogo usa o mesmo efetivo e a mesma regra de prontidão da Visão Geral.
import { hoje } from "./datas.js";
import { aplicavel, corIndice, interno, media, resultado } from "./prontidao.js";
import { isSpecialMove, TELEFERICO_NAME } from "./utils.js";

const pt = new Intl.Collator("pt-PT",{numeric:true,sensitivity:"base"});
export const limparNome = nome => String(nome ?? "").trim().replace(/\s+/g," ");
const chave = nome => limparNome(nome).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
export function validarNome(texto, lista, atual=null) {
  const nome=limparNome(texto);
  if (!nome) return {erro:"Indica o nome da manobra."};
  if (atual && isSpecialMove(atual)) return {erro:"Esta manobra está protegida."};
  if (nome===atual?.nome) return {erro:"O nome não mudou."};
  const outra=lista.find(m=>m.id!==atual?.id && chave(m.nome)===chave(nome));
  if (outra) return {outra,erro:outra.ativo ? "Já existe uma manobra com este nome." :
    "Já existe uma manobra desativada com este nome. Reativa-a para manter o histórico."};
  if (chave(nome)===chave(TELEFERICO_NAME)) return {erro:"Nome reservado para a manobra de teleférico."};
  return {nome};
}

const comData = (a,b) => (a.data||"").localeCompare(b.data||"");
const porNome = (a,b) => pt.compare(a.m.nome,b.m.nome);
const porPessoa = (a,b) => comData(a,b) || pt.compare(a.p.numero_operacional,b.p.numero_operacional);

export function indicadores(m, pessoas, estado, ref=hoje()) {
  const tele=isSpecialMove(m);
  if (!m.ativo || !estado) return {m,tele,linhas:[],valor:null,indisponivel:!estado};
  const linhas=[];
  let data=null;
  for (const p of pessoas) {
    if (!interno(p) || !aplicavel(p,m)) continue;
    const r=resultado(p,m,estado,ref);
    const dia=tele ? r.pos.reduce((max,x)=>x.data>max ? x.data : max,"") || null : r.data;
    if (dia && (!data || dia>data)) data=dia;
    linhas.push({p,...r,data:dia});
  }
  const valor=media(linhas.map(x=>x.valor));
  const com=linhas.filter(x=>x.data).length;
  return {m,tele,linhas:linhas.sort(porPessoa),valor,cor:corIndice(valor),data,com};
}

export function porPosicao(item, n) {
  return item.linhas.map(x=>({p:x.p,...x.pos[n-1]})).sort(porPessoa);
}

// As áreas e as desativadas nunca se misturam na ordenação.
export function catalogo(lista, pessoas, estado, {turno="",busca="",ordem="nome"}={}, ref=hoje()) {
  const efetivo=pessoas.filter(p=>!turno || String(p.turno_id)===String(turno));
  const termos=chave(busca).split(" ");
  const grupos={cordas:[],tele:[],arquivo:[]};
  for (const m of lista) {
    const nome=chave(m.nome);
    if (!termos.every(t=>nome.includes(t))) continue;
    const item=indicadores(m,efetivo,estado,ref);
    grupos[!m.ativo?"arquivo":item.tele?"tele":"cordas"].push(item);
  }
  const compara=(a,b)=>{
    if (a.valor==null || b.valor==null) return Number(a.valor==null)-Number(b.valor==null) || porNome(a,b);
    if (ordem==="prontidao") return a.valor-b.valor || comData(a,b) || porNome(a,b);
    if (ordem==="antigas") return comData(a,b) || porNome(a,b);
    return porNome(a,b);
  };
  grupos.cordas.sort(compara);
  grupos.tele.sort(porNome);
  grupos.arquivo.sort(porNome);
  return grupos;
}
