import test from "node:test";
import assert from "node:assert/strict";
import { catalogo, indicadores, porPosicao, validarNome } from "../manobras.js";
import { acumular, criarEstado, prontidao } from "../prontidao.js";
const ref="2026-12-31";
const m={id:1,nome:"Passagem do nó",ativo:true};
const outra={...m,id:2,nome:"Ancoragens"};
const tele={...m,id:3,nome:"Resgate em Teleférico",especial:true};
const antiga={...m,id:4,nome:"Progressão em estrutura",ativo:false};
const lista=[m,tele,outra,antiga];
const p={id:"a",numero_operacional:"909",role:"operacional",turno_id:1,ativo:true,tem_rt:true};
const pessoas=[p,{...p,id:"b",numero_operacional:"94",role:"chefe_turno",tem_rt:false},
 {...p,id:"c",turno_id:2},{...p,id:"d",turno_id:3,so_teleferico:true},
 {...p,id:"e",role:"externo"},{...p,id:"f",ativo:false},{...p,id:"g",role:"chefe_cordas"}];
const estado=criarEstado();
function treino(user_id,manobra_id,realizado_em,posicao=null) {
  acumular(estado,{user_id,manobra_id,realizado_em,posicao},ref);
}
treino("b",1,"2026-12-23");treino("c",1,"2026-09-10");treino("a",1,"2027-01-01");
for (let id of ["d","e","f","g"]) treino(id,1,ref);
treino("a",3,"2026-12-01",1);treino("c",3,"2026-12-05",2);
test("cada elegível tem o mesmo peso e datas futuras não contam",()=>{
 const i=indicadores(m,pessoas,estado,ref);
 assert.deepEqual(i.linhas.map(x=>x.p.id),["a","c","b"]);
 assert.equal(i.data,"2026-12-23");
 assert.equal(i.com,2);
 assert.equal(i.valor,(100+75)/3);
 assert.equal(i.valor,prontidao(pessoas,[m],estado,ref).valor);
});
test("zero, sem elegíveis e leitura indisponível são situações distintas",()=>{
 const t=turno=>catalogo(lista,pessoas,estado,{turno},ref);
 assert.equal(t("1").cordas[0].valor,0);
 assert.equal(t("1").cordas[1].valor,50);
 assert.equal(t("3").cordas[1].valor,null);
 assert.equal(t("3").tele[0].valor,0);
 assert.equal(t("4").tele[0].valor,null);
 assert.ok(indicadores(m,pessoas,null,ref).indisponivel);
});
test("o teleférico fica separado e mantém a ponderação por posição e o requisito RT",()=>{
 const i=indicadores(tele,pessoas,estado,ref);
 assert.equal(i.linhas.length,3);
 assert.equal(i.valor,prontidao(pessoas,[tele],estado,ref).valor);
 assert.equal(i.com,2);assert.equal(i.data,"2026-12-05");
 assert.deepEqual(porPosicao(i,1).filter(x=>x.data).map(x=>x.p.id),["a"]);
 assert.deepEqual(porPosicao(i,2).filter(x=>x.data).map(x=>x.p.id),["c"]);
 assert.ok(porPosicao(i,4).every(x=>!x.data));
});
test("ordenação por área e pesquisa por palavras sem acentos",()=>{
 const recente={...m,id:5,nome:"Linhas"};
 treino("a",5,ref);
 const ver=f=>catalogo([...lista,recente],pessoas,estado,f,ref);
 assert.deepEqual(ver({}).cordas.map(x=>x.m.id),[2,5,1]);
 assert.deepEqual(ver({ordem:"prontidao"}).cordas.map(x=>x.m.id),[2,5,1]);
 assert.deepEqual(ver({ordem:"antigas"}).cordas.map(x=>x.m.id),[2,1,5]);
 assert.equal(ver({busca:"  NO  passagem "}).cordas[0].m.id,1);
 assert.equal(ver({busca:"teleferico"}).tele[0].m.id,3);
 assert.equal(ver({busca:"PROGRESSAO"}).arquivo[0].valor,null);
});
test("edição não duplica nomes nem reutiliza o nome protegido",()=>{
 assert.ok(validarNome("   ",lista).erro);
 assert.equal(validarNome("  PASSAGEM   DO NO ",lista).outra.id,1);
 assert.equal(validarNome("Progressao em estrutura",lista,m).outra.id,4);
 assert.ok(validarNome("Resgate em teleferico",[]).erro);
 assert.ok(validarNome("Alteração",lista,tele).erro);
 assert.deepEqual(validarNome("  Passagem   vertical  ",lista,m),{nome:"Passagem vertical"});
});
