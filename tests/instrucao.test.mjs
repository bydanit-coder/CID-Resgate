import test from "node:test";
import assert from "node:assert/strict";
import { criarEstado, acumular } from "../prontidao.js";
import { historico } from "../historico.js";
import { prioridades, cobertura, frequencias, prazos, evolucao, inicioJanela, nomePosicao } from "../instrucao.js";

const ref = "2026-12-28";
const a = { id:"a", turno_id:1, role:"operacional", ativo:true, numero_operacional:"20" };
const b = { ...a, id:"b", numero_operacional:"2", role:"chefe_turno", turno_id:2 };
const rt = { ...a, curso_rt:"2023-02-02" };
const apenas = { ...b, so_teleferico:true, tem_rt:true };
const corda = { id:1, nome:"Corda", ativo:true };
const tele = { id:2, especial:true, nome:"Resgate em Teleférico", ativo:true };
const manobras = [corda,tele];
const reg = (p, realizado_em=ref, posicao=null) =>
  ({ user_id:p.id, manobra_id:posicao==null ? 1 : 2, posicao, realizado_em });
function estado(...rows) {
  const e = criarEstado();
  for (const r of rows) acumular(e,r,ref);
  return e;
}

test("Ordem por falta de histórico, antiguidade e data dentro da mesma cor", () => {
  const dias = ["2026-06-28","2026-09-28","2026-09-29","2026-03-28","2026-04-01",null];
  const pessoas = dias.map((d,i)=>({...a,id:String(i)}));
  const e = estado(...pessoas.slice(0,-1).map((p,i)=>reg(p,dias[i])));
  const lista = prioridades(pessoas,manobras,e,ref);
  assert.deepEqual(lista.map(x=>[x.p.id,x.valor]), [["5",0],["3",25],["4",50],["0",50],["1",75]]);
  assert.equal(lista[0].dias,null);
  assert.equal(lista.at(-1).dias,91);
});

test("Desempate por número operacional e exclusão de inativos, externos, chefia superior e manobras inativas", () => {
  const fora = [{ativo:false},{role:"externo"},{role:"chefe_cordas"},{turno_id:null},{so_teleferico:true}];
  const pessoas = [a,...fora.map((x,i)=>({...a,...x,id:i})),b];
  const lista = prioridades(pessoas,[...manobras,{...corda,id:3,ativo:false}],estado(),ref);
  assert.deepEqual(lista.map(x=>x.p.id),["b","a"]);
});

test("Nenhuma das quatro posições do Teleférico cria prioridades ou altera a ordem de Cordas", () => {
  const grupo = [rt,apenas,{...rt,id:"c",numero_operacional:"9"}];
  const base = prioridades(grupo,[corda],estado(),ref);
  assert.deepEqual(base.map(x=>[x.p.id,x.nome]),[["c","Corda"],["a","Corda"]]);
  for (const data of [null,"2025-01-02","2026-09-10",ref]) {
    const e = data ? estado(...[1,2,3,4].map(n=>reg(rt,data,n))) : estado();
    assert.deepEqual(prioridades(grupo,manobras,e,ref),base);
    assert.deepEqual(prioridades(grupo,[tele],e,ref),[]);
    assert.deepEqual(prioridades([apenas],manobras,e,ref),[]);
    assert.deepEqual(cobertura([rt],manobras,e,ref).map(x=>nomePosicao(x.n)),["1","2","T","VE"]);
  }
});

test("Com Cordas a verde, a falta de posição no Teleférico só aparece na cobertura", () => {
  const e = estado(reg(rt));
  for (const m of [{...tele,nome:"Designação alternativa"},{...tele,especial:false,nome:" RESGATE EM TELEFÉRICO "}]) {
    assert.deepEqual(prioridades([rt],[corda,m],e,ref),[]);
    assert.deepEqual(cobertura([rt],[corda,m],e,ref).map(x=>x.semRegisto),[1,1,1,1]);
  }
});

test("Janela de 90 datas civis, incluindo hoje, mesmo na mudança de hora", () => {
  assert.equal(inicioJanela(ref),"2026-09-30");
  assert.equal(inicioJanela("2024-04-01"),"2024-01-03");
  const e = estado(reg(rt,"2026-09-29",1),reg(rt,"2026-09-30",2),reg(rt,ref,3),reg(rt,"2026-12-29",4));
  const lista = cobertura([rt,a],manobras,e,ref);
  assert.deepEqual(lista.map(x=>[x.n,x.recentes,x.total]),[[4,0,1],[1,0,1],[2,1,1],[3,1,1]]);
  assert.equal(lista[0].semRegisto,1);
  assert.equal(lista[1].semPraticaRecente[0].data,"2026-09-29");
});

test("Repetições aumentam a frequência mas não a cobertura e os duplicados do dia contam uma vez", () => {
  const pessoas = [rt,apenas];
  const rows = [reg(rt,ref,1),reg(rt,ref,1),reg(rt,"2026-09-30",1),reg(rt,ref,2),reg(apenas,ref,2),
    reg(apenas,"2026-09-29",3),reg(apenas,"2026-12-29",4),reg({id:"fora"},ref,3)];
  const lista = cobertura(pessoas,manobras,estado(...rows),ref);
  assert.deepEqual(lista.map(x=>[x.n,x.recentes]),[[4,0],[3,0],[1,1],[2,2]]);
  // Ambas têm cobertura zero. Na posição 4 ninguém tem histórico, na 3 há um registo antigo.
  assert.deepEqual(lista.slice(0,2).map(x=>x.semRegisto),[2,1]);
  assert.deepEqual(frequencias(pessoas,manobras,[...rows,{...reg(rt,ref,3),manobra_id:1},reg(rt,ref,9)],ref),[2,2,0,0]);
  assert.deepEqual(frequencias([apenas],manobras,rows,ref),[0,1,0,0]);
});

test("Sem Teleférico aplicável não se inventa uma posição menos praticada", () => {
  assert.deepEqual(cobertura([a,b],manobras,estado(),ref),[]);
  assert.deepEqual(cobertura([rt],[{...tele,ativo:false}],estado(),ref),[]);
  assert.equal(frequencias([rt],[corda],[],ref),null);
});

test("O último dia do curso mantém a validade até ao fim do dia em Lisboa", () => {
  const pessoas = [{...a,curso_ru:"2022-12-29"}];
  assert.equal(prazos(pessoas,ref)[0].dias,1);
  assert.equal(prazos(pessoas,"2026-12-29")[0].grupo,"hoje");
  assert.equal(prazos(pessoas,"2026-12-30")[0].grupo,"caducado");
});

test("Os limites de 30 e 90 dias são inclusivos, com caducados e datas inválidas em primeiro", () => {
  const datas = ["2023-03-29","2022-12-27","2023-01-27","2023-03-28","2023-01-28","2027-01-01","2022-02-30"];
  const lista = prazos(datas.map((curso_ru,i)=>({...a,id:i,curso_ru})),ref);
  assert.deepEqual(lista.map(x=>[x.dias,x.grupo]),[[null,"verificar"],[null,"verificar"],[-1,"caducado"],
    [30,"proximo"],[31,"planear"],[90,"planear"],[91,"valido"]]);
});

test("O RA substitui o RU, o RT mantém o seu prazo e só entram internos ativos", () => {
  const op = {...rt,curso_ru:"2020-12-01",curso_ra:"2022-12-30"};
  const lista = prazos([op,{...op,ativo:false},{...op,role:"externo"},b],ref);
  assert.deepEqual(lista.map(x=>x.tipo),["ra","rt"]);
  assert.equal(lista[0].fim,"2026-12-30");
});

test("Evolução com cinco meses fechados e hoje, sem antecipar treinos e com o peso de cada pessoa", () => {
  const pessoas = [rt,{...b,turno_id:1},{...b,id:"c"}];
  const rows = [reg(b,"2026-12-29"),reg(rt,ref,1),reg(rt,"2026-11-30")];
  const serie = evolucao({ref,rows,pessoas,manobras});
  assert.deepEqual(serie.map(x=>x.data),["2026-07-31","2026-08-31","2026-09-30","2026-10-31","2026-11-30",ref]);
  assert.deepEqual(serie.map(x=>x.pct),[0,0,0,0,17,25]);
  assert.deepEqual(serie.map(x=>x.estimado),[true,true,true,true,true,false]);
  assert.equal(evolucao({ref,rows,pessoas,manobras,pessoa:"a"}).at(-1).pct,75);
  assert.equal(rows[0].realizado_em,"2026-12-29");
});

test("Prática anterior ao gráfico permanece relevante e envelhece ao passar dos meses", () => {
  const serie = evolucao({ref,rows:[reg(a,"2026-03-28")],pessoas:[a],manobras});
  assert.deepEqual(serie.map(x=>x.pct),[75,75,50,50,50,25]);
});

test("Sem elegíveis mostra ausência de valor, com elegíveis sem treino mostra zero", () => {
  const pessoas = [{...a,criada_em:"2026-12-01T10:00:00Z"}];
  const serie = evolucao({ref,rows:[],pessoas,manobras});
  assert.deepEqual(serie.map(x=>x.pct),[null,null,null,null,null,0]);
  assert.equal(serie[4].elegiveis,0);
  assert.equal(serie[5].elegiveis,1);
});

test("Auditoria reconstitui o turno à data e acompanha o operacional depois de uma transferência", () => {
  const antes = {...a,turno_id:2};
  const hist = historico({people:[a],moves:manobras,turnos:[{id:1},{id:2}],referencia:ref,eventos:[
    { id:1,tabela:"profiles",registo_id:"a",criado_em:"2026-12-01T10:00:00Z",operacao:"UPDATE",dados_antigos:antes,dados_novos:a }
  ]});
  const base = {ref,hist,rows:[reg(a,"2026-11-01")],pessoas:[a],manobras};
  assert.deepEqual(evolucao({...base,turno:1}).slice(-2).map(x=>x.pct),[null,100]);
  assert.deepEqual(evolucao({...base,turno:2}).slice(-2).map(x=>x.pct),[100,null]);
  assert.deepEqual(evolucao({...base,pessoa:"a"}).slice(-2).map(x=>x.pct),[100,100]);
});
