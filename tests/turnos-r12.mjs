// Ensaio SQL autónomo: instalar @electric-sql/pglite@0.3.15 numa pasta de testes,
// e correr CID_PGLITE=/caminho/node_modules/@electric-sql/pglite/dist/index.js node tests/turnos-r12.mjs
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
const before=await one("select (select count(*) from public.registos) as reg,(select count(*) from public.cursos_historico) as cursos,(select count(*) from public.auditoria) as aud");
assert.equal((await one("select equipa_rt from public.profiles where matricula=9301")).equipa_rt,false);
await mig('db/fase12-turnos.sql');
let target=await one("select equipa_rt,so_teleferico,equipa_cordas,auth_id,curso_rt from public.profiles where matricula=9301");
assert.deepEqual(target,{equipa_rt:true,so_teleferico:false,equipa_cordas:true,auth_id:'00000000-0000-4000-8000-000000000002',curso_rt:null});
assert.equal((await one("select equipa_rt from public.profiles where matricula=9303")).equipa_rt,false);
const after=await one("select (select count(*) from public.registos) as reg,(select count(*) from public.cursos_historico) as cursos,(select count(*) from public.auditoria) as aud");
assert.equal(after.reg,before.reg);assert.equal(after.cursos,before.cursos);
assert.ok(Number(after.aud)>Number(before.aud));
assert.ok((await one("select exists(select 1 from public.auditoria where tabela='profiles' and dados_antigos->>'matricula'='9301' and dados_antigos->>'equipa_rt'='false' and dados_novos->>'equipa_rt'='true') as ok")).ok);
await sql("set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);");
await sql("update public.profiles set equipa_cordas=false,equipa_rt=false where matricula=9301;");
target=await one("select equipa_rt,so_teleferico,equipa_cordas from public.profiles where matricula=9301");
assert.deepEqual(target,{equipa_rt:true,so_teleferico:true,equipa_cordas:false});
await sql("update public.profiles set equipa_cordas=true where matricula=9302;");
assert.equal((await one("select equipa_cordas from public.profiles where matricula=9302")).equipa_cordas,true);
await sql("update public.profiles set equipa_cordas=false,qualificacoes='{ra,rt}' where matricula=9302;");
assert.deepEqual(await one("select equipa_rt,so_teleferico,equipa_cordas,curso_rt from public.profiles where matricula=9302"),{equipa_rt:true,so_teleferico:true,equipa_cordas:false,curso_rt:null});
await sql("insert into public.profiles(matricula,nome,numero_operacional,turno_id,role,qualificacoes) values(9304,'Novo RT','904',2,'operacional','{rt}');");
assert.equal((await one("select equipa_rt from public.profiles where matricula=9304")).equipa_rt,true);
await sql("insert into public.profiles(matricula,nome,numero_operacional,turno_id,role,qualificacoes) values(9305,'Nova Formação','905',2,'operacional','{ru}');");
assert.equal((await one("select equipa_rt from public.profiles where matricula=9305")).equipa_rt,false);
await sql("select public.cid_curso((select id from public.profiles where matricula=9305),'rt',current_date-2);");
assert.equal((await one("select equipa_rt from public.profiles where matricula=9305")).equipa_rt,true);
await sql("select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);");
try{await sql("update public.profiles set equipa_cordas=true where matricula=9301;");}catch(e){if(!/permission|permissão|policy/i.test(e.message))throw e;}
assert.equal((await one("select equipa_cordas from public.profiles where matricula=9301")).equipa_cordas,false);
await sql("reset role; select set_config('request.jwt.claim.sub','',false);");
assert.equal((await one("select count(*) as n from public.registos")).n,before.reg);
console.log("OK migração, auditoria, identidade, inscrição RT automática, curso via RPC e seleção de cordas com RLS");
await db.close();
