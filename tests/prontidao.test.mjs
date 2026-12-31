import test from "node:test";
import assert from "node:assert/strict";
import { hoje, validadeCurso, limitesCurso, periodo, inicioLisboa, mesesCompletos } from "../datas.js";
import { acumular, criarEstado, corIndice, pratica, prontidao, selecionar, teleferico } from "../prontidao.js";
import { historico, relatorio } from "../historico.js";

const ref = "2026-12-28";
const pessoas = [1,2,3,4,5].map(id => ({
  id, role:id === 1 ? "chefe_turno" : "operacional", ativo:true,
  turno_id:Math.max(1,id-1), tem_rt:id<=2, numero_operacional:String(id)
}));
const manobras = [{id:1,nome:"Normal",ativo:true},{id:2,nome:"Teleférico",especial:true,ativo:true}];
const turnos = [1,2,3,4].map(id => ({id,nome:"T"+id}));
const treino = (user_id,manobra_id,posicao=null,realizado_em=ref) => ({user_id,manobra_id,posicao,realizado_em});
const registos = [treino(1,1),treino(2,1),treino(1,2,1)];
function estado(regs = registos) {
  const e = criarEstado();
  for (const r of regs) acumular(e,r,ref);
  return e;
}
const painel = (people,regs,mes) => {
  const hist=historico({people,moves:manobras,turnos,eventos:[],referencia:ref});
  return relatorio(hist,regs,periodo("mensal",mes,null,ref));
};
for (const [pos,pct] of [[[],0],[[1],50],[[2],17],[[3],17],[[4],17],[[1,2],67],[[2,3,4],50],[[1,2,3,4],100]]) {
  test("Teleférico " + (pos.join("+") || "sem prática") + " produz " + pct + "% em todas as vistas", () => {
    const rows = pos.map(n=>treino(1,2,n));
    const a = [{ ...pessoas[0],so_teleferico:true }];
    const e=estado(rows), r=painel(a,rows,"2026-12");
    const individual=teleferico(1,e.telePosData,ref);
    assert.equal(Math.round(individual.valor),pct);
    assert.equal(individual.emFalta.length,4-pos.length);
    assert.equal(prontidao(a,manobras,e,ref).pct,pct);
    assert.deepEqual([r.geral.pct,r.rt.pct,r.per[0].rt.pct,r.series[0].values.at(-1)],[pct,pct,pct,pct]);
    assert.equal(r.totalAct,pos.length);
  });
}

test("O mesmo operacional só pesa uma vez, mesmo com mais manobras ou num turno maior",()=>{
  const dados = estado();
  assert.equal(prontidao(pessoas,manobras,dados,ref).pct,25);
  assert.equal(prontidao(pessoas.slice(0,2),manobras,dados,ref).valor,62.5);
  assert.equal(prontidao(pessoas.slice(0,3),manobras,dados,ref).pct,42);
  assert.equal(prontidao(pessoas,manobras,dados,ref).elegiveis,5);
  const r = painel(pessoas,registos,"2026-12");
  assert.deepEqual(r.per.map(x=>x.m.pct),[63,0,0,0]);
  assert.equal(r.geral.pct,25);
  assert.equal(r.rt.elegiveis,2);
});
test("A seleção limita também o Teleférico e limpar repõe o turno",()=>{
  const equipa=pessoas.slice(0,2);
  const m=prontidao(selecionar(equipa,new Set(["1"])),manobras,estado(),ref);
  assert.equal(m.pct,75);
  assert.equal(m.total,2);
  assert.equal(prontidao(selecionar(equipa,new Set()),manobras,estado(),ref).pct,63);
});
test("Sem elegíveis é diferente de zero e exclui chefia global, externos e inativos",()=>{
  const excluidos=[{...pessoas[0],ativo:false},{...pessoas[0],role:"externo"},
    {...pessoas[0],role:"chefe_cordas"},{...pessoas[0],turno_id:null}];
  assert.equal(prontidao(excluidos,manobras,estado(),ref).pct,null);
  assert.equal(prontidao([pessoas[3]],manobras,estado(),ref).pct,0);
  assert.equal(prontidao(pessoas,[],estado(),ref).pct,null);
  assert.equal(prontidao([{...pessoas[4],so_teleferico:true}],manobras,estado(),ref).pct,null);
  assert.equal(corIndice(null),"none");
});
test("A apresentação arredonda só no fim",()=>{
  const dados=estado([treino(1,2,2)]);
  const rt=prontidao(pessoas,[manobras[1]],dados,ref);
  assert.equal(rt.pct,8);
  assert.equal(rt.individuais[0].pct,17);
});
test("Cada posição usa a sua prática mais recente, ignorando duplicados e datas futuras",()=>{
  const e=estado([treino(1,2,1),treino(1,2,1,"2022-01-01"),treino(1,2,1),treino(1,2,2,"2026-12-29")]);
  assert.equal(teleferico(1,e.telePosData,ref).valor,50);
  assert.equal(pratica("2020-12-28",ref).valor,25);
  assert.equal(pratica(null,ref).valor,0);
});
test("Meses civis completos e fronteiras da cor",()=>{
  assert.equal(mesesCompletos("2026-01-31","2026-02-28"),1);
  for (const [d,cor] of [["2026-09-29","g"],["2026-09-28","y"],["2026-06-29","y"],["2026-06-28","r"],
      ["2026-03-29","r"],["2026-03-28","k"]]) assert.equal(pratica(d,ref).cor,cor);
});
test("O curso vale todo o dia do quarto aniversário, incluindo ano bissexto",()=>{
  const ver = d => validadeCurso("2022-12-29",d).cor;
  assert.deepEqual(["2024-12-28","2024-12-29","2025-12-29","2026-12-28","2026-12-29","2026-12-30"].map(ver),["g","y","r","r","r","k"]);
  assert.equal(validadeCurso("2024-02-29","2028-02-29").fim,"2028-02-29");
  assert.equal(validadeCurso("2024-02-29","2028-03-01").cor,"k");
  assert.equal(validadeCurso("2096-02-29","2100-02-28").fim,"2100-02-28");
});
test("A data em Lisboa inclui as duas mudanças de hora",()=>{
  assert.equal(hoje(new Date("2026-06-30T23:10:00Z")),"2026-07-01");
  assert.equal(inicioLisboa("2026-03-29"),"2026-03-29T00:00:00.000Z");
  assert.equal(inicioLisboa("2026-03-30"),"2026-03-29T23:00:00.000Z");
  assert.equal(inicioLisboa("2026-10-25"),"2026-10-24T23:00:00.000Z");
  assert.equal(inicioLisboa("2026-10-26"),"2026-10-26T00:00:00.000Z");
});
test("O RU inicial antecede as especializações e a sua renovação é independente",()=>{
  const h=[{tipo:"ru",data:"2022-12-29"},{tipo:"rt",data:"2023-02-02"}];
  assert.equal(limitesCurso(h,"ru","add",ref).max,ref);
  assert.equal(limitesCurso(h,"ru","edit",ref).max,"2023-02-02");
  assert.equal(limitesCurso([],"rt","add",ref).faltaRU,false);
  h.push({tipo:"ru",data:"2026-07-01"});
  assert.equal(limitesCurso(h,"rt","edit",ref).min,"2022-12-29");
  assert.equal(limitesCurso(h,"ru","edit",ref).min,"2022-12-30");
  assert.equal(limitesCurso(h,"ru","add",ref).min,"2026-07-02");
});
test("Mensal e anual param na referência, incluindo fevereiro e datas futuras",()=>{
  assert.equal(periodo("mensal","2024-02",null,ref).fim,"2024-02-29");
  assert.equal(periodo("mensal","2026-02",null,ref).fim,"2026-02-28");
  assert.equal(periodo("mensal","2026-12",null,ref).fim,ref);
  assert.equal(periodo("anual",null,2026,ref).cortes.at(-1).key,ref);
  assert.throws(()=>periodo("mensal","2027-01",null,ref),RangeError);
  assert.throws(()=>periodo("anual",null,2027,ref),RangeError);
});
test("Janeiro exclui a prática posterior, incluindo riscos e tendência",()=>{
  const r=painel(pessoas,registos,"2026-01");
  assert.equal(r.totalAct,0);
  assert.equal(r.geral.pct,0);
  assert.equal(r.rt.pct,0);
  assert.equal(r.risco.length,5);
  assert.ok(r.series.every(x=>x.values.every(v=>v===0)));
  assert.equal(r.estimado,true);
});
test("Troca de turno e número preserva o enquadramento do treino de cada dia",()=>{
  const antigo={...pessoas[0],numero_operacional:"17"}, atual={...antigo,turno_id:2,numero_operacional:"42"};
  const eventos=[
    {id:1,tabela:"profiles",operacao:"INSERT",dados_novos:antigo,criado_em:"2026-01-01T10:00:00Z"},
    {id:2,tabela:"profiles",operacao:"UPDATE",dados_antigos:antigo,dados_novos:atual,criado_em:"2026-06-30T23:10:00Z"}
  ];
  const hist=historico({people:[atual],moves:manobras,turnos,eventos,referencia:ref});
  assert.equal(hist.consultar("profiles",1,"2026-06-30").valor.numero_operacional,"17");
  assert.equal(hist.consultar("profiles",1,"2026-07-01").valor.numero_operacional,"42");
  assert.equal(hist.composicao("2025-12-31").people.length,0);
  const regs=[treino(1,1,null,"2026-06-30"),treino(1,2,1,"2026-07-01")];
  const r=relatorio(hist,regs,periodo("anual",null,2026,ref));
  assert.deepEqual(r.atividade.map(t=>t.n),[1,1,0,0]);
  const junho=relatorio(hist,regs,periodo("mensal","2026-06",0,ref));
  assert.equal(junho.per[0].m.pct,50);
  assert.equal(junho.per[1].m.pct,null);
  assert.equal(junho.series[0].values[0],null);
});
test("A manobra desativada continua identificável no histórico",()=>{
  const antes=manobras[0],depois={ ...antes,nome:"Renomeada",ativo:false };
  const hist=historico({ people:pessoas,moves:[depois],turnos,referencia:ref,eventos:[
    {id:1,tabela:"manobras",operacao:"UPDATE",dados_antigos:antes,dados_novos:depois,criado_em:"2026-05-01T11:00:00Z"}
  ]});
  assert.equal(hist.composicao("2026-03-01").moves[0].nome,"Normal");
  assert.equal(hist.composicao("2026-06-01").moves.length,0);
});
