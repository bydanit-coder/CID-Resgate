// Ensaio SQL autónomo: instalar @electric-sql/pglite@0.3.15 numa pasta de testes,
// e correr CID_PGLITE=/caminho/node_modules/@electric-sql/pglite/dist/index.js node tests/turnos-r13.mjs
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
const antesFiltro=await retrato();
await mig("db/filtros-lote.sql");
assert.deepEqual(await retrato(),antesFiltro);
assert.equal((await one("select bool_and(cordas_definido) as ok from public.profiles")).ok,true);
const chefe="00000000-0000-4000-8000-000000000020";
const mat=n=>"00000000-0000-4000-8000-0000000000"+n;
const login=async n=>sql(`set role authenticated; select set_config('request.jwt.claim.sub','${mat("0"+n)}',false);`);
const sair=()=>sql("reset role; select set_config('request.jwt.claim.sub','',false);");
const equipa=async()=> (await one("select public.cid_equipa() as grupo")).grupo;
const ler=async uid=>(await equipa()).find(p=>p.id===uid);
const decidir=(uid,incluir,versao)=>`select public.cid_decidir_cordas('${uid}',${incluir},${versao})`;
const recusar=async q=>{
  await sql("savepoint tentativa");
  let erro;
  try {await sql(q)} catch(e){erro=e}
  await sql("rollback to savepoint tentativa; release savepoint tentativa");
  assert.match(erro?.message||"",/permission|permissão|policy|Atualiza a ficha|dispositivo|operacional ativo/i);
};
await sql("begin;");
await sql("insert into public.manobras(nome) values ('Treino de teste')");
await login(1);
await sql("insert into public.profiles(matricula,nome,numero_operacional,turno_id,role,ativo) values(9306,'Sem curso','906',1,'operacional',true)");
const novo=await one("select id,cordas_definido,equipa_cordas,versao_efetivo from public.profiles where matricula=9306");
assert.equal(novo.cordas_definido,false);assert.equal(novo.equipa_cordas,false);
await recusar(decidir(novo.id,true,novo.versao_efetivo));
await recusar(`update public.profiles set equipa_cordas=true where id='${novo.id}'`);
await sair();
const treino=(id,rt=false)=>`insert into public.registos(user_id,manobra_id,realizado_em,posicao) select '${id}',id,current_date,${rt?1:"null"} from public.manobras where ativo and especial is ${rt} limit 1`;
const outro=(await one("select id from public.profiles where matricula=9304")).id;
await login(2);
assert.ok((await ler(novo.id)).tem_conta===false);
assert.ok(!(await ler(outro))&&!(await ler(mat(40))));
assert.ok(!(await equipa()).some(p=>"email" in p||"auth_id" in p||"matricula" in p));
await recusar(decidir(outro,true,1));
await recusar(decidir(mat(40),true,1));
await recusar(treino(outro));await recusar(treino(novo.id,true));
await sql(treino(novo.id));
assert.equal((await ler(novo.id)).cordas_definido,false);
await sql(decidir(novo.id,false,novo.versao_efetivo));
assert.equal((await ler(novo.id)).cordas_definido,true);
assert.equal((await ler(novo.id)).equipa_cordas,false);
await recusar(decidir(novo.id,true,novo.versao_efetivo));
await sql(decidir(novo.id,true,(await ler(novo.id)).versao_efetivo));
assert.equal((await ler(novo.id)).equipa_cordas,true);
await sql(decidir(chefe,false,(await ler(chefe)).versao_efetivo));
assert.ok((await ler(chefe)).equipa_rt&&!(await ler(chefe)).equipa_cordas);
await sair();
assert.equal((await one(`select count(*)::int as n from public.auditoria where registo_id='${novo.id}' and tabela='profiles' and user_id='${chefe}' and operacao='UPDATE'`)).n,2);
await sql(`insert into auth.users(id,email,email_confirmed_at) values ('${mat('03')}','gestor@example.invalid',now());
 update public.profiles set auth_id='${mat('03')}',email='gestor@example.invalid',gestor=true where id='${mat(30)}'`);
await login(3);
const candidatos=await equipa();
assert.ok(candidatos.some(p=>p.id===novo.id&&p.tem_curso_cordas===false));
assert.ok(candidatos.some(p=>p.id===mat(30)&&p.tem_curso_cordas===true));
assert.ok(!candidatos.some(p=>p.id===outro||p.id===mat(40)||"auth_id" in p||"email" in p||"versao_efetivo" in p||"tem_conta" in p||"qualificacoes" in p));
await recusar(decidir(novo.id,false,3));
await sair();
await sql(`update public.profiles set gestor=false where id='${mat(30)}'`);
await login(3);
assert.ok(!(await equipa()).some(p=>"tem_curso_cordas" in p));
await recusar(decidir(novo.id,false,3));
await sair();
await login(1);
await sql(`update public.profiles set turno_id=2 where id='${novo.id}'`);
const trans=await one(`select equipa_cordas,cordas_definido from public.profiles where id='${novo.id}'`);
assert.deepEqual(trans,{equipa_cordas:false,cordas_definido:false});
await sql(`update public.profiles set role='externo',turno_id=null,companhia='CCGMO' where id='${novo.id}'`);
await recusar(treino(novo.id));
await sql(`update public.profiles set role='operacional',turno_id=1,companhia=null where id='${novo.id}'`);
assert.equal((await one(`select cordas_definido from public.profiles where id='${novo.id}'`)).cordas_definido,false);
assert.equal((await one(`select count(*)::int as n from public.registos where user_id='${novo.id}'`)).n,1);
await sair();
await sql("commit;");
console.log("OK R13 · autorização por turno, estados, treino fora da equipa, concorrência, transferências, auditoria");
await db.close();
