-- Usar apenas no ensaio transacional de tests/restauro.cjs.
savepoint regras_cursos;
set local timezone='Europe/Lisbon';
set local role authenticated;
select pg_temp.sessao(9);
-- Usar o mesmo conjunto de colunas do formulário e exercitar a promoção com o trigger da fase 1.
reset role;
insert into auth.users(id,email,email_confirmed_at) values(pg_temp.pessoa(10),'teste10@cm-lisboa.pt',now());
set local role authenticated;
insert into public.profiles(id,email,numero_operacional,role,turno_id,ativo)
 values(pg_temp.pessoa(10),'teste10@cm-lisboa.pt','9010','operacional',2,true) returning id;
select pg_temp.verificar((select role='operacional' from public.profiles where id=pg_temp.pessoa(10)),'inserção da ficha');
select public.cid_chefe_turno(pg_temp.pessoa(10),2);
select pg_temp.verificar((select role='chefe_turno' from public.profiles where id=pg_temp.pessoa(10)),'troca de chefia com a migração nova');
update public.profiles set turno_id=1 where id=pg_temp.pessoa(10);
select pg_temp.verificar((select role='operacional' and turno_id=1 from public.profiles where id=pg_temp.pessoa(10)),'transferência com a migração nova');
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'rt',current_date-6)$$);
select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-5);
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'ra',current_date-6)$$);
select public.cid_curso(pg_temp.pessoa(6),'rt',current_date-4);
select public.cid_curso(pg_temp.pessoa(6),'ra',current_date-4);
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'ru',p_del=>true)$$);
select pg_temp.rejeitar($$update public.cursos_historico set data=current_date-3 where tipo='ru' and user_id=pg_temp.pessoa(6)$$);
select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-2);
select pg_temp.verificar((select curso_ru=current_date-2 and curso_rt=current_date-4 and curso_ra=current_date-4
  from public.profiles where id=pg_temp.pessoa(6)), 'renovação do RU depois das especializações');
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-2)$$);
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'ru',current_date+1)$$);
select pg_temp.rejeitar($$update public.cursos_historico set data=current_date-3 where tipo='ru' and data=current_date-5 and user_id=pg_temp.pessoa(6)$$);
select pg_temp.rejeitar($$update public.profiles set curso_rt=null where id=pg_temp.pessoa(6)$$);
update public.cursos_historico set data=current_date-1 where user_id=pg_temp.pessoa(6) and tipo='ru' and data=current_date-2;
select pg_temp.verificar((select curso_ru=current_date-1 from public.profiles where id=pg_temp.pessoa(6)),'correção ativa');
select public.cid_curso(pg_temp.pessoa(6),'ru',p_del=>true);
select pg_temp.verificar((select curso_ru=current_date-5 and curso_ra=current_date-4 from public.profiles where id=pg_temp.pessoa(6)),'reposição de RU');
select public.cid_curso(pg_temp.pessoa(6),'rt',p_del=>true);
select pg_temp.verificar((select curso_rt is null and curso_ra=current_date-4 from public.profiles where id=pg_temp.pessoa(6)),'RA preservado');
select pg_temp.sessao(6);
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'ru',current_date)$$);
rollback to regras_cursos;
