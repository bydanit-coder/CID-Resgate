import test from "node:test";
import assert from "node:assert/strict";
import { periodo } from "../datas.js";
import { historico,relatorio } from "../historico.js";
import { prepararAuditoria,filtrarAuditoria,csvAuditoria,validarIntervalo } from "../auditoria.js";

const ref="2026-12-30",mes=periodo("mensal","2026-12",null,ref);
const a={id:"a",ativo:true,role:"operacional",turno_id:1,numero_operacional:"701",curso_ru:"2022-12-30",curso_rt:"2024-01-30"};
const b={...a,id:"b",numero_operacional:"205",curso_ra:"2022-12-29",so_teleferico:true};
const x={...a,id:"x",role:"externo",turno_id:null,numero_operacional:"999"};
const moves=[{id:1,nome:"Ancoragens",ativo:true},{id:2,nome:"Teleférico",especial:true,ativo:true}];
const turnos=[{id:1,nome:"T1"},{id:2,nome:"T2"}];
const hist=(people=[a,b,x],eventos=[])=>historico({people,moves,turnos,eventos,referencia:ref});
const treino=(id,user_id,manobra_id,realizado_em=ref,posicao=null)=>({id,user_id,manobra_id,realizado_em,posicao});
const treinos=[treino(1,"a",1),treino(2,"a",2,ref,1),treino(3,"a",2,ref,3),treino(4,"x",1)];
const antigo={...a,numero_operacional:"333",turno_id:2,gestor:true,curso_ru:"2022-01-01"};
const alteracao={id:1,tabela:"profiles",registo_id:"a",operacao:"UPDATE",dados_antigos:antigo,
  dados_novos:{...a,gestor:false},criado_em:"2026-12-16T13:21:48Z",user_numero:"Chefia"};
test("Atividade conta posições e pessoas distintas. Externos ficam na auditoria",()=>{
  const r=relatorio(hist(),treinos,mes);
  assert.deepEqual(r.atividadeTotal,{nome:"",dias:1,n:3,participantes:1});
  assert.deepEqual(r.semTreino,[b]);
  assert.equal(prepararAuditoria(hist(),treinos,[],[a,b,x]).manobras.length,4);
  assert.equal(r.geral.elegiveis,2);
  assert.equal(r.evolucao.at(-1).pct,r.geral.pct);
});
test("Cordas, posições RT e práticas antigas têm denominadores próprios",()=>{
  const r=relatorio(hist(),[...treinos,treino(5,"b",2,"2026-06-30",2)],mes);
  assert.equal(r.rc.elegiveis,1);
  assert.equal(r.rt.elegiveis,2);
  assert.deepEqual(r.manobras.map(x=>[x.n,x.bad,x.sem]),[[1,0,0]]);
  assert.deepEqual(r.posicoesRT.map(x=>[x.n,x.antigas,x.sem.length]),[[1,0,1],[2,1,1],[3,0,1],[4,0,2]]);
});
test("Sem elegíveis difere de prontidão zero e de treino antigo",()=>{
  const r=relatorio(hist(),treinos,mes,"2");
  assert.equal(r.geral.pct,null);
  assert.equal(r.totalAct,0);
  assert.deepEqual(r.risco,[]);
  const c=relatorio(hist(),[treino(6,"a",1,"2026-01-03")],mes);
  assert.equal(c.manobras[0].sem,0);
  assert.equal(c.manobras[0].bad,1);
  assert.equal(c.semTreino.length,2);
  assert.equal(relatorio(hist(),[],mes).geral.pct,0);
});
test("Mudança de turno a meio do mês preserva atividade e evita duplicar participantes",()=>{
  const h=hist([a],[alteracao]),regs=[treino(7,"a",1,"2026-12-15"),treino(8,"a",1)];
  const r=relatorio(h,regs,mes);
  assert.deepEqual(r.atividade.map(t=>t.participantes),[1,1]);
  assert.equal(r.atividadeTotal.participantes,1);
  assert.equal(relatorio(h,regs,mes,"2").totalAct,1);
  assert.equal(relatorio(h,regs,mes,"2").geral.elegiveis,0);
  assert.equal(relatorio(h,regs,mes,"1").totalAct,1);
});
test("Validade inclui o último dia, respeita RA e limita o aviso a 90 dias",()=>{
  const r=relatorio(hist([a,b,{...a,id:"c",curso_ru:"2023-03-30"},{...a,id:"d",curso_ru:"2023-03-31"}]),[],mes);
  assert.equal(r.ate,"2027-03-30");
  assert.deepEqual(r.cursos.map(c=>[c.p.id,c.tipo,c.caducado]),[["b","RA",true],["a","RU",false],["c","RU",false]]);
});
test("Auditoria cobre vários campos, autor, número e turno anteriores ou atuais",()=>{
  const dados=prepararAuditoria(hist([a],[alteracao]),[],[alteracao],[a]);
  const linha=dados.alteracoes[0];
  assert.ok(linha.detalhes.some(x=>x.includes("333 → 701")));
  assert.ok(linha.detalhes.some(x=>x.includes("T2 → T1")));
  assert.ok(linha.detalhes.some(x=>x.includes("Sim → Não")));
  for(const [turno,num] of [["1","701"],["2","333"]])
    assert.equal(filtrarAuditoria([linha],{turno,num,por:"chef",tipo:"cursos"}).length,1);
  assert.equal(filtrarAuditoria([linha],{tipo:"DELETE"}).length,0);
});
test("A mudança de dia em Lisboa identifica os lançamentos posteriores",()=>{
  const dados=prepararAuditoria(hist(),["22:59","23:01"].map((hr,i)=>({...treino(i,"a",1,"2026-07-04"),
    criado_em:"2026-07-04T"+hr+":00Z"})),[],[a]);
  const tardios=filtrarAuditoria(dados.manobras,{tipo:"late"});
  assert.deepEqual(tardios.map(r=>[r.reg,r.hora]),[["2026-07-05","00:01"]]);
  assert.equal(filtrarAuditoria(dados.manobras,{move:"2"}).length,0);
});
test("Reativação só para uma desativação com ficha ainda inativa",()=>{
  const e={...alteracao,dados_novos:{...a,ativo:false}};
  const filtrado=p=>filtrarAuditoria(prepararAuditoria(hist([p]),[],[e],[p]).alteracoes,{tipo:"reativar"});
  assert.equal(filtrado(a).length,0);
  assert.equal(filtrado(e.dados_novos)[0].reatId,a.id);
});
test("CSV preserva horas e aspas, protege fórmulas e não exporta emails ou campos arbitrários",()=>{
  const evento={...alteracao,user_numero:'=x("1")',dados_novos:{...a,email:"oculto@example.invalid",segredo:"oculto"}};
  const csv=csvAuditoria(prepararAuditoria(hist(),[],[evento],[a,b,x]).alteracoes);
  assert.ok(csv.includes("'=x(")&&csv.includes('""1""'));
  assert.ok(csv.includes("13:21")&&!csv.includes("oculto"));
});
test("Bloqueia datas vazias, impossíveis, invertidas ou futuras",()=>{
  for (const [de,ate] of [["",ref],["2026-02-29",ref],[ref,"2026-01-01"],[ref,"2027-01-01"]])
    assert.ok(validarIntervalo(de,ate,ref));
  assert.equal(validarIntervalo(ref,ref,ref),"");
});
test("Agendamento aparece em Cursos sem repetir qualificações inalteradas",()=>{
  const antes={...a,qualificacoes:["ru","rt"],acompanhamento:["ru","rt"],processos:{}};
  const depois={...structuredClone(antes),processos:{rt:{estado:"agendado",prevista:"2027-01-03"}}};
  const e={...alteracao,dados_antigos:antes,dados_novos:depois};
  const linhas=prepararAuditoria(hist([depois],[e]),[],[e],[depois]).alteracoes;
  const filtrado=filtrarAuditoria(linhas,{tipo:"cursos"});
  assert.equal(filtrado.length,1);
  assert.equal(filtrado[0].detalhes.length,1);
  assert.match(filtrado[0].detalhes[0],/RT · Agendado/);
});

test("O relatório conta o treino pontual na atividade e mantém as médias",()=>{
  const fora={...a,id:"p",equipa_cordas:false,equipa_rt:false,cordas_definido:false};
  const antes=relatorio(hist([a]),treinos,mes);
  const comTreino=relatorio(hist([a,fora]),[...treinos,treino(5,"p",1)],mes);
  assert.deepEqual(comTreino.geral,antes.geral);
  assert.deepEqual(comTreino.rc,antes.rc);
  assert.equal(comTreino.atividadeTotal.n,antes.atividadeTotal.n+1);
  assert.equal(comTreino.atividadeTotal.participantes,2);
});
