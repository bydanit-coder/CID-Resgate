// Ensaio SQL autónomo: instalar @electric-sql/pglite@0.3.15 numa pasta de testes,
// e correr CID_PGLITE=/caminho/node_modules/@electric-sql/pglite/dist/index.js node tests/chefias-r14.mjs
// Nunca usa a base de dados real.
const { PGlite } = await import(process.env.CID_PGLITE || "@electric-sql/pglite");
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url), file=p=>readFileSync(new URL(p,root),'utf8');
const db=new PGlite();
const sql=async(q)=>await db.exec(q);
async function mig(p){try{await sql(file(p));console.log('OK',p)}catch(e){console.error('ERRO',p,e.message);throw e}}
await sql(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select current_user::text$$;
grant usage on schema auth to authenticated,anon;`);
for(const f of ['Migrations/migração completa','db/fase1.sql','db/fase2.sql','db/fase8a.sql','db/fase8b.sql','db/fase10.sql'])await mig(f);
const one=async(q)=>(await db.query(q)).rows[0];
await sql(`insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000001','chefe@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000002','op@example.invalid',now());
 insert into public.profiles(id,auth_id,nome,email,role,matricula,numero_operacional,turno_id,equipa_cordas,equipa_rt,qualificacoes,acompanhamento) values
 ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001','Chefe','chefe@example.invalid','chefe_cordas',null,null,null,false,false,'{}','{}'),
 ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','Turno','op@example.invalid','chefe_turno',9301,'901',1,true,false,'{ru,rt}','{ru,rt}'),
 ('00000000-0000-4000-8000-000000000030',null,'Formacao',null,'operacional',9302,'902',1,false,false,'{ra}','{ra}'),
 ('00000000-0000-4000-8000-000000000040',null,'Externo',null,'externo',9303,'903',null,false,false,'{rt}','{rt}');
 insert into public.registos(user_id,manobra_id,realizado_em,posicao)
 select '00000000-0000-4000-8000-000000000020',id,current_date-10,1 from public.manobras where especial;
 `);
await mig("db/fase12-turnos.sql");
await sql("insert into public.profiles(matricula,nome,numero_operacional,turno_id,role,qualificacoes) values(9304,'Outro turno','904',2,'operacional','{rt}');");

const retrato=()=>one("select jsonb_agg(to_jsonb(p)-'cordas_definido' order by id) as fichas,(select count(*) from public.auditoria) as aud from public.profiles p");
const retrato12=await retrato();
await mig("db/fase13-prontidao.sql");
assert.deepEqual(await retrato(),retrato12);
assert.equal((await one("select bool_and(cordas_definido) as ok from public.profiles")).ok,true);
const before=await retrato();
await mig("db/fase14-chefias.sql");
assert.deepEqual(await retrato(),before,"migração sem alterar fichas ou auditoria");
const id=n=>"00000000-0000-4000-8000-0000000000"+n;
const login=async n=>sql(`set role authenticated; select set_config('request.jwt.claim.sub','${id(n)}',false);`);
const sair=()=>sql("reset role; select set_config('request.jwt.claim.sub','',false);");
const reject=async q=>{await assert.rejects(sql(q),/permissão|permission|Atualiza|última chefia/i)};
const action=(uid,t,inc,v)=>`select public.cid_definir_chefia_turno('${uid}',${t},${inc},${v})`;
const read=uid=>one(`select role,turno_id,versao_efetivo,qualificacoes,equipa_cordas,equipa_rt,cordas_definido,auth_id from public.profiles where id='${uid}'`);
const heads=async t=>(await db.query(`select numero_operacional from public.profiles where turno_id=${t} and ativo and role='chefe_turno' order by numero_operacional`)).rows.map(x=>x.numero_operacional);
const chief=id(20), novo=id(50), outro=id(60);
await sql(`insert into auth.users(id,email,email_confirmed_at) values ('${id("03")}','novo@example.invalid',now()),('${id("04")}','eu@example.invalid',now());
 insert into public.profiles(id,matricula,nome,numero_operacional,turno_id,role,auth_id,email) values
 ('${novo}',9310,'Chefe sem cursos','110',1,'operacional',null,null),
 ('${outro}',9311,'Outro turno','111',2,'operacional','${id("04")}','eu@example.invalid');`);
const original=await read(novo), chiefOriginal=await read(chief);
await login("02");
await reject(action(novo,1,true,1));
await sair();
await login("04");
await reject(action(novo,1,true,1));
await sair();
await sql("set role anon");
await reject(action(novo,1,true,1));
await sair();
await login("01");
await reject(`select public.cid_chefe_turno('${novo}',1)`);
await reject(action(novo,2,true,1));
await reject(action(id(40),1,true,1));
await reject(action(novo,1,true,999));
await sql(action(novo,1,true,1));
assert.deepEqual(await heads(1),["110","901"]);
const promoted=await read(novo);
assert.deepEqual({...promoted,role:"operacional",versao_efetivo:1},original);
assert.deepEqual(await read(chief),chiefOriginal);
await reject(action(novo,1,true,1));
await reject(action(chief,1,false,chiefOriginal.versao_efetivo));
await sair();
await sql(`update public.profiles set auth_id='${id("03")}',email='novo@example.invalid' where id='${novo}'`);
await login("03");
const equipo=(await one("select public.cid_equipa() as grupo")).grupo;
assert.ok(equipo.some(p=>p.id===chief)&&equipo.some(p=>p.id===novo));
assert.ok(!equipo.some(p=>p.id===outro));
assert.ok(!equipo.some(p=>"email" in p||"matricula" in p));
const q=equipo.find(p=>p.id===id(30));
await sql(`select public.cid_decidir_cordas('${q.id}',true,${q.versao_efetivo})`);
await reject(`select public.cid_decidir_cordas('${outro}',true,1)`);
await reject(action(chief,1,false,chiefOriginal.versao_efetivo));
await reject(`select public.cid_gerir('${chief}','ativo',false)`);
await sair();
await login("02");
const q2=(await one("select public.cid_equipa() as grupo")).grupo.find(p=>p.id===id(30));
await sql(`select public.cid_decidir_cordas('${q2.id}',false,${q2.versao_efetivo})`);
await sair();
const v=(await read(novo)).versao_efetivo;
await login("01");
await sql(action(novo,1,false,v));
assert.deepEqual(await heads(1),["901"]);
await reject(action(chief,1,false,chiefOriginal.versao_efetivo));
await sair();
await login("03");
await reject(`select public.cid_decidir_cordas('${q.id}',true,${q2.versao_efetivo+1})`);
await sair();
assert.equal((await read(novo)).auth_id,id("03"));
assert.equal((await read(novo)).equipa_cordas,false);
assert.deepEqual(await read(chief),chiefOriginal);
const a=await one(`select count(*)::int n from public.auditoria where tabela='profiles' and registo_id='${novo}' and operacao='UPDATE' and dados_antigos->>'role' is distinct from dados_novos->>'role' and user_id='${id(10)}'`);
assert.equal(a.n,2);
console.log("OK R14 · co-chefias sem cursos, autorização, isolamento, auditoria, remoção, última chefia, versões e histórico");
await db.close();
