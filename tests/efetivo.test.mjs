import test from "node:test";
import assert from "node:assert/strict";
import { criarEstado, acumular, aplicavel, interno, prontidao } from "../prontidao.js";
import { prioridades, cobertura, frequencias, prazos } from "../instrucao.js";
import { membroTurno, modalidades, planoCursos, trimestres, avisos, dispositivo, proposta, csvProposta, segue, situacao } from "../efetivo.js";

const ref="2026-12-29";
const cid={ativo:true,role:"operacional",turno_id:3,id:"1",matricula:5100,numero_operacional:"500",
  equipa_cordas:false,equipa_rt:true,qualificacoes:["rt"],acompanhamento:["rt"]};
const ext={...cid,id:"2",role:"externo",turno_id:null,matricula:5101,numero_operacional:"501",companhia:"Outra"};
const fora={...cid,id:"3",equipa_rt:false,curso_rt:"2022-12-29"};
const cordas={id:1,nome:"Cordas",ativo:true},tele={id:2,nome:"Teleférico",ativo:true,especial:true},manobras=[cordas,tele];
const grupo=[cid,ext,fora];
test("CID só teleférico sem data conserva o turno, não cria prioridades de cordas",()=>{
  assert.equal(modalidades(cid),"Só teleférico");
  assert.ok(interno(cid)&&aplicavel(cid,tele)&&!aplicavel(cid,cordas));
  assert.ok(avisos(cid,ref).includes("RT sem data"));
  assert.deepEqual(prioridades(grupo,manobras,criarEstado(),ref),[]);
  assert.equal(interno(fora),false);
  assert.equal(aplicavel(fora,tele),false);
  assert.equal(aplicavel({...cid,equipa_cordas:true,qualificacoes:[]},cordas),true);
  assert.equal(aplicavel({...cid,curso_rt:"2008-05-01"},tele),true);
});
test("A Companhia só conta os internos das equipas, o dispositivo também inclui externos inscritos",()=>{
  const est=criarEstado();
  const regs=[{user_id:"2",manobra_id:2,realizado_em:ref,posicao:1}];
  acumular(est,regs[0],ref);
  assert.equal(prontidao(grupo,manobras,est,ref).elegiveis,1);
  assert.equal(prontidao(grupo,manobras,est,ref).pct,0);
  assert.equal(dispositivo(grupo,est,ref).pct,25);
  assert.equal(dispositivo(grupo,est,ref).externos,1);
  assert.equal(cobertura(grupo,manobras,est,ref,true)[0].total,2);
  assert.deepEqual(frequencias(grupo,manobras,regs,ref,true),[1,0,0,0]);
  assert.deepEqual(frequencias(grupo,manobras,regs,ref),[0,0,0,0]);
});
test("RA mesmo sem data dispensa RU, o RT continua autónomo",()=>{
  const p={...cid,qualificacoes:["ru","ra","rt"],acompanhamento:["ru","ra","rt"],curso_ru:"2022-03-01",curso_rt:"2023-02-01"};
  assert.deepEqual(planoCursos([p],ref).map(x=>x.t),["rt","ra"]);
  assert.deepEqual(prazos([p],ref).map(x=>x.tipo),["rt"]);
  assert.equal(segue({...p,acompanhamento:["ru","rt"]},"ru"),false);
  assert.equal(segue({...p,acompanhamento:["ra"]},"rt"),false);
  assert.equal(planoCursos([{...p,ativo:false}],ref).length,0);
});
test("Validade inclusiva, agenda e plano anual independentes da participação",()=>{
  const p={...fora,processos:{rt:{estado:"agendado",prevista:"2027-01-30"}}};
  const ativos=[p,{...ext,equipa_rt:false}];
  const lista=planoCursos(ativos,ref);
  assert.equal(lista[0].dias,0);
  assert.equal(lista[0].estado,"agendado");
  assert.equal(lista[1].prazo,"sem");
  assert.equal(situacao(p,"rt","2026-12-30").prazo,"caducado");
  assert.deepEqual(trimestres(lista,2026).map(x=>x.total),[0,0,0,1]);
  assert.deepEqual(trimestres(lista,2027).map(x=>x.rt),[0,0,0,0]);
  const csv=csvProposta(proposta(lista,()=>'=1+"1"'));
  assert.ok(csv.includes("'=1+\"\"1\"\"")&&csv.includes("Outra")&&csv.includes("Sem data"));
});
test("Fim de um ciclo concluído volta à lista de encaminhamento",()=>{
  const p={...cid,curso_rt:"2024-01-15",processos:{rt:{estado:"concluido",data:"2024-01-15"}}};
  assert.equal(situacao(p,"rt",ref).estado,"concluido");
  assert.equal(situacao(p,"rt","2027-11-25").estado,"pendente");
});

test("Gestão do turno inclui todas as fichas ativas da CID e conserva o universo de prontidão",()=>{
 const formacao={...cid,id:"4",equipa_rt:false,qualificacoes:["ra"],acompanhamento:["ra"]};
 const desconhecido={...formacao,id:"5",qualificacoes:[],acompanhamento:[]};
 const equipaPorConfirmar={...desconhecido,id:"6",equipa_cordas:true};
 const est=criarEstado();
 assert.ok(membroTurno(formacao));
 assert.ok(membroTurno(equipaPorConfirmar));
 assert.ok(membroTurno(desconhecido) && !membroTurno(ext) && !membroTurno({...formacao,ativo:false}));
 assert.deepEqual(prontidao([cid,formacao],manobras,est,ref).individuais.map(x=>x.p.id),["1"]);
 assert.deepEqual(prontidao([cid,{...formacao,equipa_cordas:true}],manobras,est,ref).individuais.map(x=>x.p.id),["1","4"]);
 assert.equal(dispositivo([cid,formacao],est,ref).elegiveis,1);
});

test("Treinar sem integrar não altera a média nem as prioridades de cordas",()=>{
 const est=criarEstado(), titular={...cid,id:"t",equipa_cordas:true,equipa_rt:false};
 const fora={...titular,id:"f",equipa_cordas:false,cordas_definido:false};
 const antes=prontidao([titular],manobras,est,ref);
 acumular(est,{user_id:"f",manobra_id:cordas.id,realizado_em:ref},ref);
 for (const definido of [false,true]){
   const lista=[titular,{...fora,cordas_definido:definido}];
   assert.deepEqual(prontidao(lista,manobras,est,ref),antes);
   assert.deepEqual(prioridades(lista,manobras,est,ref),prioridades([titular],manobras,est,ref));
 }
 assert.equal(prontidao([titular,{...fora,cordas_definido:true,equipa_cordas:true}],manobras,est,ref).pct,50);
});

test("Filtros de lote: cursos sem data, RT, equipa sem curso e exclusão de elementos não ativos",async()=>{
 const {separarCordas,noFiltroLote,filtrosLote,ordemNumero}=await import("../efetivo.js");
 const membro=(n,ec,rt,curso)=>({id:String(n),numero_operacional:String(n),role:"operacional",turno_id:1,ativo:true,equipa_cordas:ec,equipa_rt:rt,tem_curso_cordas:curso});
 const lista=[membro(1020,true,false,false),membro(20,false,true,false),membro(18,false,false,true),membro(4,true,true,true),membro(90,false,false,false),
   {...membro(5,true,true,true),ativo:false},{...membro(6,true,true,true),role:"externo"}];
 const ns=arr=>arr.map(x=>x.numero_operacional);
 assert.deepEqual(filtrosLote,["equipa","teleferico","todos"]);
 assert.deepEqual(ns(lista.filter(p=>noFiltroLote(p,"equipa")).sort(ordemNumero)),["4","1020"]);
 assert.deepEqual(ns(lista.filter(p=>noFiltroLote(p,"teleferico")).sort(ordemNumero)),["4","20"]);
 assert.deepEqual(ns(lista.filter(p=>noFiltroLote(p,"todos")).sort(ordemNumero)),["4","18","20"]);
 assert.deepEqual(separarCordas(lista.slice(0,5).sort(ordemNumero)).map(ns),[["4","1020"],["18","20","90"]]);
});
