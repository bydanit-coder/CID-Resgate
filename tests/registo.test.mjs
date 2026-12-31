import test from "node:test";
import assert from "node:assert/strict";
import { situacaoHoje, prepararLote, resumoLote, contagem, excecoes } from "../registo.js";

const corda = {id:1,nome:"Elevação em corda",ativo:true};
const tele = {id:2,nome:"Resgate em Teleférico",ativo:true,especial:true};
const p = {id:"a",ativo:true,role:"operacional",turno_id:1,numero_operacional:"9101"};
const rt = {...p,id:"b",numero_operacional:"9102",role:"chefe_turno",tem_rt:true};
const exclusivo = {...p,id:"c",numero_operacional:"9103",so_teleferico:true,tem_rt:true};
const dia="2026-12-28";
const registo = (manobra_id,posicao=null,realizado_em=dia)=>({manobra_id,posicao,realizado_em});

test("A conclusão de Cordas e das quatro posições mantém o estado individual dos cartões",()=>{
  const dados=[registo(1), ...[1,2,3,4].map(pos=>registo(2,pos))];
  const cartoes=[corda,tele,{...corda,id:3}];
  const estados=cartoes.map(m=>situacaoHoje(m,dados,dia));
  assert.deepEqual(estados.map(x=>[x.feito,x.n]),[[true,1],[true,4],[false,0]]);
  assert.ok(cartoes.every(m=>!situacaoHoje(m,dados,"2026-12-29").feito));
});

test("Um registo normal só bloqueia a mesma manobra no mesmo dia",()=>{
  const dados=[registo(1,null,"2026-12-27"),registo(2,1)];
  assert.equal(situacaoHoje(corda,dados,dia).feito,false);
  assert.equal(situacaoHoje(corda,[...dados,registo("1")],dia).feito,true);
  assert.equal(situacaoHoje(corda,[registo(1),registo(1)],dia).n,1);
});

test("Cada posição é independente e só as quatro posições válidas completam o cartão",()=>{
  const dados=[registo(2,2),registo(2,1),registo(2,1),registo(2,3,"2026-12-27"),registo(2,null),registo(2,7)];
  assert.deepEqual(situacaoHoje(tele,dados,dia),{feito:false,posicoes:[1,2],n:2});
  assert.equal(situacaoHoje(tele,[...dados,registo(2,3),registo(2,4)],dia).feito,true);
  assert.equal(situacaoHoje(tele,dados,"2026-12-29").n,0);
});

test("A revisão do lote conta apenas os pares aplicáveis",()=>{
  const lote=prepararLote([p,rt,exclusivo],[corda,tele],["a","b","c"],["1","2"]);
  assert.deepEqual(lote.pares.map(x=>[x.p.id,x.m.id]),[["a",1],["b",1],["b",2],["c",1],["c",2]]);
  assert.equal(lote.alterado,false);
  assert.equal(excecoes(lote),"Fora do dispositivo · 1");
  assert.equal(lote.pontuais,1);
});

test("A indisponibilidade, uma saída do turno ou uma desativação exige nova seleção",()=>{
  for (const fora of [{role:"chefe_cordas"},{role:"externo"},{turno_id:null},{ativo:false}]) {
    const lote=prepararLote([{...p,...fora}],[corda],["a"],[1]);
    assert.ok(lote.alterado);
    assert.equal(lote.pares.length,0);
  }
  assert.ok(prepararLote([p],[{...corda,ativo:false}],["a"],[1]).alterado);
  assert.ok(prepararLote([p],[corda],["b"],[1]).alterado);
  assert.ok(prepararLote([p],[corda],["a","a"],[1]).alterado);
});

test("Um lote só com incompatibilidades não contém registos",()=>{
  assert.equal(prepararLote([p],[tele],["a"],[2]).pares.length,0);
  assert.equal(prepararLote([exclusivo],[corda],["c"],[1]).pares.length,1);
  assert.equal(contagem(0),"0 registos");
  assert.equal(contagem(1),"1 registo");
});

test("A confirmação mostra apenas os números aplicáveis, o dia escolhido e a posição exata",()=>{
  const lote=prepararLote([p,exclusivo],[corda,tele],["a","c"],[1,2]);
  lote.pares[2].posicao=4;
  const texto=resumoLote(lote,"2026-12-27");
  assert.match(texto,/27\/12\/2026 · 3 registos/);
  assert.match(texto,/Elevação em corda · 9101, 9103\n/);
  assert.match(texto,/Teleférico · 9103 \(VE\)/);
  assert.match(texto,/Excluídos do lote/);
  assert.ok(!JSON.stringify(exclusivo).includes("posicao"));
});
