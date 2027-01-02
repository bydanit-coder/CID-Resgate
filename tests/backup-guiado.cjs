// Exige PostgreSQL descartável local com cid_resgate_testes vazia. Nunca utiliza credenciais do projeto.
const {Client}=require('pg');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),dist=path.join(root,'dist');
const kit=JSON.parse(fs.readFileSync(path.join(dist,fs.readdirSync(dist).find(f=>/^cid-/.test(f)),'recuperacao.json')));
const db=new Client({host:'127.0.0.1',port:Number(process.env.PGPORT),user:'postgres',database:'cid_resgate_testes'});
const q=(sql,args)=>db.query(sql,args);
const val=async sql=>Object.values((await q(sql)).rows[0])[0];
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const mapa=[1,2,3].map(n=>({antiga:id(n),nova:id(10+n)}));
const mock=`
 create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,last_sign_in_at timestamptz,deleted_at timestamptz);
 create function auth.jwt() returns jsonb language sql stable as $j$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $j$;
 create function auth.uid() returns uuid language sql stable as $j$ select (auth.jwt()->>'sub')::uuid $j$;
 create function auth.role() returns text language sql stable as $j$ select current_user::text $j$;
 grant usage on schema auth to anon,authenticated;`;
const users=async (offset,n=3)=>{
 for(let i=1;i<=n;i++)await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[id(offset+i),'ensaio.'+i+'@cm-lisboa.pt']);
};
async function sessao(n,m='password',s=0){
 await q('reset role');
 await q("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:id(n),amr:[{method:m,timestamp:Math.floor(Date.now()/1000)-s}]})]);
 await q('set local role authenticated');
}
async function recusar(cmd,erro=/permi|palavra|denied/i){
 await q('savepoint tentativa');await assert.rejects(q(cmd),erro);await q('rollback to tentativa');
}
const rpc="select public.cid_copia_guiada()->>'conteudo'";
async function testar(){
 const {gerarSQL,criarPacote,cifrar,abrirCofre,validarDados}=await import('../cofre.js');
 await db.connect();
 try {
  assert.ok(await val("select current_database()='cid_resgate_testes' and to_regnamespace('auth') is null and not exists(select from pg_roles where rolname in('anon','authenticated')) and not exists(select from pg_tables where schemaname='public')"));
  await q('begin;'+mock+'savepoint origem;');
  const inicial=kit.sql.split('-- Integrado somente')[0].replace(/^begin;$/m,'');
  await q(inicial);
  await users(0);
  await q(`insert into public.turnos values(1,'Um'),(2,'Dois');
   insert into public.manobras(id,nome) values('${id(9)}','Cordas');
   insert into public.profiles(id,auth_id,email,role,nome,numero_operacional,matricula,turno_id,equipa_cordas,cordas_definido) values
   ('${id(1)}','${id(1)}','ensaio.1@cm-lisboa.pt','chefe_cordas','Titular',null,null,null,false,true),
   ('${id(22)}','${id(2)}','ensaio.2@cm-lisboa.pt','chefe_turno','Chefe','8102',9102,1,true,true),
   ('${id(23)}','${id(3)}','ensaio.3@cm-lisboa.pt','operacional','Teste','8103',9103,2,true,true),
   ('${id(24)}',null,null,'operacional','D''Água <b>teste</b>','8104',9104,1,true,true);
   insert into cid_priv.vinculos select auth_id,id from public.profiles where matricula is not null and auth_id is not null;
   insert into public.registos(user_id,manobra_id,realizado_em,criado_por) select '${id(24)}','${id(9)}',current_date-i,'${id(22)}' from generate_series(1,1001)i;
   insert into public.cursos_historico(user_id,tipo,data,criado_por) values('${id(24)}','ru',current_date-45,'${id(1)}');
   insert into cid_priv.rp_origem values(current_date-365);
   insert into cid_priv.rp_arquivo(inicio,anual,turno,versao,autor,nota,fonte)
    values(date_trunc('year',current_date-365),true,0,1,'${id(1)}','{}','{"v":1234567890123456789}');
   alter sequence public.registos_id_seq restart with 5001;
   set local role anon`);
  await recusar(rpc);
  for(const n of [2,3,4]){await sessao(n);await recusar(rpc);}
  await sessao(1,'otp');await recusar(rpc);
  await sessao(1,'password',3600);await recusar(rpc);
  await sessao(1);
  const conteudo=await val(rpc);
  const dados=validarDados(conteudo);
  assert.equal(dados.contagens['public.registos'],1001);
  assert.equal(dados.contagens['public.profiles'],4);
  console.log('OK · conta ativa, palavra-passe recente, isolamento, doze tabelas e 1001 registos');
  if(process.env.CID_FICTICIA)fs.writeFileSync(process.env.CID_FICTICIA,conteudo,{mode:0o600});
  const frase='exemplo local só para o ensaio';
  const c=await cifrar(conteudo,kit,frase);
  const resultado=await abrirCofre(c,frase);
  assert.equal(resultado.conteudo,conteudo);
  await assert.rejects(abrirCofre(c,'outra frase de teste'));
  await assert.rejects(abrirCofre(c.slice(0,-10),frase));
  c[c.length-5]^=1;await assert.rejects(abrirCofre(c,frase));
  const copia=JSON.parse(conteudo);copia.tabelas['public.registos'].pop();
  assert.throws(()=>validarDados(JSON.stringify(copia)));
  assert.throws(()=>gerarSQL(resultado,[],true));
  assert.throws(()=>gerarSQL(resultado,mapa.slice(0,1)));
  assert.throws(()=>gerarSQL(resultado,[mapa[0],mapa[0]],true));
  console.log('OK · cifragem, integridade, truncagem, frase errada e proteção dos acessos');
  const restaurar=(m,parcial=false)=>gerarSQL(resultado,m,parcial).replace(/^begin;$/m,'').replace(/commit;\s*$/,'');
  await q('rollback to origem;savepoint novo;');
  await users(10);
  const script=restaurar(mapa);
  await recusar(restaurar(mapa.map((m,i)=>({...m,nova:mapa[(i+1)%3].nova}))),/UID/);
  assert.equal(await val("select to_regnamespace('cid_priv')"),null);
  await q('savepoint interrupcao;'+script.split('do $recuperar$')[0]);
  await q('rollback to interrupcao');
  assert.equal(await val("select to_regnamespace('cid_priv')"),null);
  await q(script);
  await recusar(script,/ocupado/);
  await sessao(11);
  const depois=validarDados(await val(rpc));
  assert.deepEqual(depois.contagens,dados.contagens);
  for(const [t,linhas] of Object.entries(dados.tabelas)){
   const remap=linhas.map(x=>{
     const linha={...x};
     for(const campo of (t==='public.profiles'?['auth_id']:t==='cid_priv.vinculos'?['conta']:[])){
       if(linha[campo])linha[campo]=mapa.find(m=>m.antiga===linha[campo]).nova;
     }
     return JSON.stringify(linha);
   });
   assert.deepEqual(depois.tabelas[t].map(x=>JSON.stringify(x)).sort(),remap.sort(),t);
  }
  assert.equal(await val('select cid_priv.meu_id()'),id(1));
  assert.equal(await val('select count(*)::int from public.profiles'),4);
  await q("select public.cid_convite('cancelar')");
  await sessao(12);assert.equal(await val('select cid_priv.meu_id()'),id(22));
  assert.equal(await val('select count(*)::int from public.registos'),1001);await recusar(rpc);
  await sessao(13);assert.equal(await val('select count(*)::int from public.registos'),0);
  await recusar("select * from cid_priv.rp_arquivo");
  await q("reset role");
  assert.equal(await val("select fonte->>'v' from cid_priv.rp_arquivo"),'1234567890123456789');
  assert.equal(await val("select nextval('public.registos_id_seq')"),'5001');
  console.log('OK · interrupção, recusa de duplicados e e-mails trocados, restauro exato, chefias, RLS e sequências');
  await q('rollback to novo');await users(10,1);
  await q(restaurar(mapa.slice(0,1),true));await sessao(11);
  assert.equal(await val('select count(*)::int from public.profiles where auth_id is null'),3);
  assert.equal(await val('select count(*)::int from public.registos'),1001);
  console.log('OK · apenas a chefia com acesso, preservação das restantes fichas e do histórico');
 }finally{await q('rollback');await db.end();}
}
testar().catch(e=>{console.error(e.message,e.where,e.position);process.exitCode=1;});
