-- Após as migrações em base de ensaio. Não alterar inscrições por causa de uma data.
select pg_temp.verificar(not exists(select from public.profiles where role<>'chefe_cordas' and
(equipa_rt<>(curso_rt is not null) or equipa_cordas<>(role<>'externo' and not so_teleferico))),'migração das equipas');
select pg_temp.verificar(not exists(table antes_treinos except table public.registos)
 and not exists(table antes_cursos except table public.cursos_historico),'histórico intacto');
set local role authenticated;
select pg_temp.sessao(9);
insert into public.profiles(matricula,nome,numero_operacional,role,turno_id,equipa_rt,qualificacoes,acompanhamento)
 values(7100,'Exemplo','771','operacional',2,true,'{rt}','{rt}');
insert into public.registos(user_id,manobra_id,realizado_em,posicao)
 select id,pg_temp.pessoa(102),current_date,2 from public.profiles where matricula=7100;
select pg_temp.rejeitar($$insert into public.registos(user_id,manobra_id,realizado_em)
 select id,pg_temp.pessoa(101),current_date from public.profiles where matricula=7100$$);
select pg_temp.verificar((select so_teleferico and turno_id=2 and curso_rt is null from public.profiles where matricula=7100),'CID só teleférico sem data');
update public.profiles set equipa_cordas=false,equipa_rt=false,qualificacoes='{ru,ra,rt}',acompanhamento='{ru,ra,rt}' where id=pg_temp.pessoa(6);
select pg_temp.verificar((select acompanhamento='{ra,rt}' from public.profiles where id=pg_temp.pessoa(6)),'RA substitui RU sem datas');
select public.cid_curso(pg_temp.pessoa(6),'ra',current_date-200);
select public.cid_curso(pg_temp.pessoa(6),'rt',current_date-180);
select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-400);
select pg_temp.rejeitar($$select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-1)$$);
select pg_temp.rejeitar($$select public.cid_processo(id,'ru','proposto',null,versao_efetivo) from public.profiles where id=pg_temp.pessoa(6)$$);
select public.cid_processo(id,'rt','agendado',current_date+4,versao_efetivo) from public.profiles where id=pg_temp.pessoa(6);
select pg_temp.verificar((select curso_rt=current_date-180 and not equipa_rt and not equipa_cordas and processos->'rt'->>'estado'='agendado' from public.profiles where id=pg_temp.pessoa(6)),'agenda independente da validade e equipas');
select pg_temp.rejeitar($$select public.cid_processo(pg_temp.pessoa(6),'rt','proposto',null,1)$$);
select public.cid_curso(pg_temp.pessoa(6),'rt',current_date);
select pg_temp.verificar((select processos->'rt'->>'estado'='concluido' and not equipa_rt from public.profiles where id=pg_temp.pessoa(6)),'revalidação concluída');
select pg_temp.rejeitar($$insert into public.registos(user_id,manobra_id,realizado_em,posicao) values(pg_temp.pessoa(6),pg_temp.pessoa(102),current_date,1)$$);
update public.profiles set equipa_rt=true where id=pg_temp.pessoa(6);
select public.cid_curso(pg_temp.pessoa(6),'rt',p_del=>true);
select public.cid_curso(pg_temp.pessoa(6),'rt',p_del=>true);
select pg_temp.verificar((select equipa_rt and so_teleferico and curso_rt is null from public.profiles where id=pg_temp.pessoa(6)),'eliminar data preserva integração');
insert into public.registos(user_id,manobra_id,realizado_em,posicao) values(pg_temp.pessoa(8),pg_temp.pessoa(102),current_date,4);
update public.profiles set equipa_rt=false where id=pg_temp.pessoa(8);
select pg_temp.rejeitar($$insert into public.registos(user_id,manobra_id,realizado_em,posicao) values(pg_temp.pessoa(8),pg_temp.pessoa(102),current_date,1)$$);
select pg_temp.sessao(6);
select pg_temp.verificar(exists(select from jsonb_array_elements(public.cid_equipa()) p where p->>'id'=pg_temp.pessoa(6)::text and p->>'equipa_rt'='true' and not p ? 'qualificacoes'),'equipa sem dados reservados');
select pg_temp.rejeitar($$select public.cid_processo(pg_temp.pessoa(6),'rt','pendente',null,1)$$);
update public.profiles set equipa_cordas=true where id=pg_temp.pessoa(6);
select pg_temp.verificar((select not equipa_cordas from public.profiles where id=pg_temp.pessoa(6)),'só chefia muda participação');
insert into public.registos(user_id,manobra_id,realizado_em,posicao) values(pg_temp.pessoa(6),pg_temp.pessoa(102),current_date,3);
reset role;
