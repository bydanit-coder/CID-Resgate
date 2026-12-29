import test from "node:test";
import assert from "node:assert/strict";
import {ler,controloRegistos,chaveRegisto} from "../resiliencia.js";

const a={user_id:"u1",manobra_id:1,realizado_em:"2026-12-29",posicao:null};
const b={...a,manobra_id:2,posicao:3};
const falha=async()=>{throw new TypeError("Failed to fetch");};
const sessao=()=>"a";
const criar=(enviar,consultar=falha)=>controloRegistos({sessao,enviar,consultar});

test("Uma leitura pode recuperar de uma falha de ligação sem repetir mais de uma vez",async()=>{
  for (const primeira of [falha,()=>({status:503,error:{message:"indisponível"}})]) {
    let n=0;
    const r=await ler(()=>++n===1 ? primeira() : {data:[1]},200,1);
    assert.deepEqual(r.data,[1]);
    assert.equal(n,2);
  }
  let n=0;
  await assert.rejects(ler(()=>{n++;return falha();},200,1));
  assert.equal(n,2);
});

test("Recusa de acesso e dados inválidos terminam sem repetição",async()=>{
  for (const status of [400,401,403]) {
    let n=0;
    const r=await ler(()=>{ n++; return {status,error:{message:"sem acesso"}}; });
    assert.equal(r.status,status);
    assert.equal(n,1);
  }
});

test("O prazo total cancela consultas lentas",async()=>{
  let sinal;
  await assert.rejects(ler(()=>({abortSignal(s){sinal=s;return new Promise(()=>{});}}),15,1),/Timeout/);
  assert.equal(sinal.aborted,true);
});

test("Um pedido repetido durante a gravação não produz um segundo envio",async()=>{
  let n=0, terminar;
  const c=criar(async linhas=>{n++;assert.equal(linhas.length,2);return new Promise(ok=>terminar=ok);});
  const p=c.guardar([a,{...a,posicao:undefined},b]);
  assert.ok(c.emCurso());
  assert.equal((await c.guardar([{...b,posicao:"3"}])).naoEnviado,true);
  terminar({count:1});
  assert.deepEqual(await p,{inserted:1,ignored:2});
  assert.equal(n,1);
  assert.equal(c.emCurso(),false);
});

test("Após perda da resposta, o histórico confirma as chaves sem atribuir autoria",async()=>{
  let n=0;
  const c=criar(async()=>{n++;return falha();},async dia=>{
    assert.equal(dia,"2026-12-29");
    return [a,{...b,manobra_id:"2"}];
  });
  assert.deepEqual(await c.guardar([a,b]),{verificado:true});
  assert.equal(n,1);
  assert.equal(c.pendentes(),0);
});

test("Uma coincidência parcial não confirma o lote nem reenvia a parte em falta",async()=>{
  const proximos=[{...b,user_id:"u2"},{...b,posicao:4},{...b,manobra_id:3},{...b,realizado_em:"2026-12-28"}];
  for (const r of proximos) assert.notEqual(chaveRegisto(r),chaveRegisto(b));
  const dados=[a,...proximos];
  let n=0;
  const c=criar(async()=>{n++;return {error:{message:"Ligação perdida"},status:0};},async()=>dados);
  assert.ok((await c.guardar([a,b])).incerto);
  assert.equal(c.pendentes(),1);
  assert.deepEqual(await c.verificar(),{confirmados:0,total:1});
  dados.push(b);
  assert.deepEqual(await c.verificar(),{confirmados:1,total:1});
  assert.equal(c.pendentes(),0);
  assert.equal(n,1);
});

test("Os pedidos recusados não entram na verificação de respostas perdidas",async()=>{
  let leituras=0;
  const c=criar(async()=>({status:403,error:{}}),async()=>{leituras++;return [];});
  assert.ok((await c.guardar([a])).recusado);
  assert.equal(c.pendentes(),0);
  assert.equal(leituras,0);
});

test("O fim da sessão descarta as verificações e respostas tardias",async()=>{
  let atual={}, terminar;
  const c=controloRegistos({sessao:()=>atual,enviar:()=>new Promise(ok=>terminar=ok),consultar:falha});
  const p=c.guardar([b]);
  atual={};
  c.limpar();
  terminar({status:0,error:{}});
  assert.ok((await p).error);
  assert.equal(c.pendentes(),0);
  assert.equal(c.emCurso(),false);
  assert.equal(await c.verificar(),null);
});
