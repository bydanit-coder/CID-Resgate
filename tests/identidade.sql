-- Dentro de ensaiar(), só com dados fictícios.
select pg_temp.verificar(not exists(select from public.profiles where auth_id is distinct from id),'contas migradas');
select pg_temp.verificar(not exists(table antes_treinos except table public.registos)
 and not exists(table antes_cursos except table public.cursos_historico)
 and not exists(table antes_audit except table public.auditoria),'histórico original');
insert into auth.users(id,email,email_confirmed_at) values
 (pg_temp.pessoa(21),'acesso21@cm-lisboa.pt',null),(pg_temp.pessoa(22),'acesso22@cm-lisboa.pt',now());
set local role authenticated;
select pg_temp.sessao(9);
select pg_temp.verificar(cid_priv.cordas(),'titular após migração');
select pg_temp.rejeitar($$update public.profiles set auth_id=null$$);
select pg_temp.rejeitar($$update public.profiles set email=null$$);
select pg_temp.rejeitar($$update public.profiles set matricula=1089$$);
select pg_temp.rejeitar($$insert into public.profiles(id,matricula,numero_operacional,role,turno_id) values(pg_temp.pessoa(34),1234,'84','operacional',1)$$);
insert into public.profiles(matricula,nome,numero_operacional,role,turno_id,ativo)
 values(8123,'Teste sem conta','86','operacional',1,true);
do $$begin
 begin insert into public.profiles(matricula,numero_operacional,role,turno_id) values(8123,'87','operacional',1);
 raise exception 'Matrícula duplicada'; exception when unique_violation then null; end;
 begin insert into public.profiles(numero_operacional,role,turno_id) values('87','operacional',1);
 raise exception 'Matrícula em falta'; exception when check_violation then null; end;
 begin insert into public.profiles(matricula,numero_operacional,role,turno_id) values(8124,'086','operacional',1);
 raise exception 'Número duplicado'; exception when unique_violation then null; end;
end$$;
select pg_temp.verificar((select auth_id is null and email is null from public.profiles where matricula=8123),'ficha sem acesso');
select public.cid_curso(id,'ru',current_date-6) from public.profiles where matricula=8123;
insert into public.registos(user_id,manobra_id,realizado_em)
 select id,pg_temp.pessoa(101),current_date-4 from public.profiles where matricula=8123;
select pg_temp.rejeitar($$select public.cid_acesso(id,null,'teste3@cm-lisboa.pt') from public.profiles where matricula=8123$$);
select public.cid_acesso(id,null,'acesso21@cm-lisboa.pt') from public.profiles where matricula=8123;
select pg_temp.rejeitar($$select public.cid_acesso(id,null,'acesso22@cm-lisboa.pt') from public.profiles where matricula=8123$$);
select pg_temp.sessao(21);
select pg_temp.verificar(not cid_priv.ativo() and not exists(select from public.profiles),'conta por confirmar');
reset role;
update auth.users set email_confirmed_at=now() where id=pg_temp.pessoa(21);
set local role authenticated;
select pg_temp.verificar((select matricula=8123 and id<>auth.uid() from public.profiles)
 and (select count(*)=1 from public.registos) and (select count(*)=1 from public.cursos_historico),'conta distinta e histórico próprio');
select pg_temp.rejeitar($$select public.cid_acesso(cid_priv.meu_id(),auth.uid(),null)$$);
select pg_temp.rejeitar($$insert into public.registos(user_id,manobra_id,realizado_em,criado_por)
 values(cid_priv.meu_id(),pg_temp.pessoa(101),current_date-2,auth.uid())$$);
insert into public.registos(user_id,manobra_id,realizado_em) values(cid_priv.meu_id(),pg_temp.pessoa(101),current_date-2);
select pg_temp.sessao(9);
select pg_temp.verificar(exists(select from public.auditoria a join public.profiles p on a.user_id=p.id
 where p.matricula=8123 and a.tabela='registos' and a.dados_novos->>'criado_por'=p.id::text),'autor estável');
select public.cid_acesso(id,auth_id,'acesso22@cm-lisboa.pt') from public.profiles where matricula=8123;
select pg_temp.rejeitar($$select public.cid_acesso(pg_temp.pessoa(3),pg_temp.pessoa(3),'acesso21@cm-lisboa.pt')$$);
select pg_temp.sessao(21);
select pg_temp.verificar(not cid_priv.ativo() and not exists(select from public.registos),'antiga conta bloqueada');
select pg_temp.sessao(22);
select pg_temp.verificar((select count(*)=2 from public.registos),'nova conta encontra treinos');
select pg_temp.sessao(9);
select public.cid_acesso(id,auth_id,null) from public.profiles where matricula=8123;
select pg_temp.sessao(22);
select pg_temp.verificar(not cid_priv.ativo(),'desassociação');
reset role;
select pg_temp.sessao(null);
delete from auth.users where id=pg_temp.pessoa(3);
select pg_temp.verificar((select auth_id is null and email is null from public.profiles where id=pg_temp.pessoa(3))
 and exists(select from public.registos where user_id=pg_temp.pessoa(3)),'eliminação de conta sem perder ficha');
set local role authenticated;
select pg_temp.sessao(9);
select public.cid_convite('preparar','teste1@cm-lisboa.pt','Teste um');
select pg_temp.sessao(1);
select public.cid_convite('aceitar');
select pg_temp.sessao(9);
select public.cid_convite('concluir','teste1@cm-lisboa.pt');
select pg_temp.sessao(1);
select pg_temp.verificar(cid_priv.cordas(),'sucessão após migração');
reset role;
