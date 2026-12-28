-- Base de ensaio vazia com esquema CID e auth.uid(). Executar dentro de BEGIN / ROLLBACK.
do $$begin
 if exists(select from public.profiles) or exists(select from public.registos)
 or exists(select from auth.users) then raise exception 'Exige uma base de ensaio vazia.'; end if;
end$$;
create function pg_temp.verificar(ok boolean, caso text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Falhou %',caso; end if; end $$;
create function pg_temp.pessoa(n int) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.sessao(n int) returns void language sql as $$select set_config('request.jwt.claim.sub',pg_temp.pessoa(n)::text,true)$$;
create function pg_temp.rejeitar(comando text) returns void language plpgsql as $$
begin
 begin execute comando;
 exception when insufficient_privilege or raise_exception then return; end;
 raise exception 'Operação devia ter sido recusada';
end$$;
insert into auth.users(id,email,email_confirmed_at) select pg_temp.pessoa(i),'teste'||i||'@cm-lisboa.pt',now() from generate_series(1,9) i;
insert into public.turnos(id,nome) overriding system value values (1,'T1'),(2,'T2');
insert into public.manobras(id,nome,especial) values(pg_temp.pessoa(101),'Instrução',false),(pg_temp.pessoa(102),'Resgate em Teleférico',true);
insert into public.profiles(id,email,numero_operacional,nome,role,turno_id,ativo,gestor,curso_rt)
 select pg_temp.pessoa(i),'teste'||i||'@cm-lisboa.pt',case when i<>1 then (9000+i)::text end,'Teste '||i,
 case when i=1 then 'chefe_cordas' when i in(2,5) then 'chefe_turno' when i=8 then 'externo' else 'operacional' end,
 case when i in(1,8) then null when i in(5,6) then 2 else 1 end,i<>7,i=4,current_date-300 from generate_series(1,8)i;
insert into public.registos(user_id,manobra_id,realizado_em,criado_por)
 select pg_temp.pessoa(i),pg_temp.pessoa(101),current_date-10,pg_temp.pessoa(i) from generate_series(2,8)i;
select pg_temp.verificar(not has_table_privilege('anon','public.v_ultimo_registo','select'),'vista anónima');
select pg_temp.verificar(not exists(select from pg_proc where pronamespace='public'::regnamespace and prosecdef and
 (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute'))),'funções privilegiadas públicas');
set local role authenticated;
select pg_temp.verificar(row_security_active('public.profiles') and row_security_active('public.registos'),'RLS ativa');
select pg_temp.sessao(3);
select pg_temp.verificar((select count(*)=1 from public.profiles),'perfil próprio');
select pg_temp.verificar((select count(*)=1 from public.registos),'histórico próprio');
select pg_temp.verificar((select count(*)=1 from public.v_ultimo_registo),'vista respeita RLS');
select pg_temp.verificar(jsonb_array_length(public.cid_equipa())=3 and not(public.cid_equipa()->0 ?| array['email','curso_rt','curso_ru','curso_ra']),'equipa mínima');
select pg_temp.verificar(jsonb_array_length(public.cid_estado())=3 and not exists(select from jsonb_array_elements(public.cid_estado()) r where (r->>'user_id')::uuid=pg_temp.pessoa(6)),'indicadores do turno');
select pg_temp.rejeitar('select public.cid_backup()');
select pg_temp.rejeitar('select public.cid_gerir(pg_temp.pessoa(2),''ativo'',false)');
select pg_temp.rejeitar('insert into public.registos(user_id,manobra_id,realizado_em) values(pg_temp.pessoa(6),pg_temp.pessoa(101),current_date-1)');
insert into public.registos(user_id,manobra_id,realizado_em,posicao) values
 (pg_temp.pessoa(3),pg_temp.pessoa(102),current_date-1,1),(pg_temp.pessoa(3),pg_temp.pessoa(102),current_date-1,2);
insert into public.registos(user_id,manobra_id,realizado_em,posicao) values(pg_temp.pessoa(3),pg_temp.pessoa(102),current_date-1,2)
 on conflict (user_id,manobra_id,realizado_em,posicao) do nothing;
select pg_temp.verificar((select count(*)=3 from public.registos),'duas posições e duplicado');
select pg_temp.sessao(4);
select pg_temp.verificar((select count(*)=5 from public.registos),'gestor do turno');
select pg_temp.rejeitar('select public.cid_gerir(pg_temp.pessoa(3),''gestor'',true)');
-- A delegação termina quando o operacional muda de turno.
select pg_temp.sessao(1);
update public.profiles set turno_id=2 where id=pg_temp.pessoa(4);
select pg_temp.sessao(4);
select pg_temp.verificar((select not gestor and turno_id=2 from public.profiles),'delegação retirada na mudança');
select pg_temp.verificar((select count(*)=1 from public.registos),'gestor transferido tem só histórico próprio');
select pg_temp.sessao(2);
select pg_temp.verificar(not exists(select from public.registos where user_id=pg_temp.pessoa(4)),'turno anterior perdeu acesso');
select pg_temp.sessao(5);
select pg_temp.verificar(exists(select from public.registos where user_id=pg_temp.pessoa(4)),'novo turno ganhou acesso');
select pg_temp.sessao(1);
update public.profiles set turno_id=1 where id=pg_temp.pessoa(4);
select pg_temp.sessao(2);
select pg_temp.rejeitar('select public.cid_gerir(pg_temp.pessoa(6),''ativo'',false)');
select public.cid_gerir(pg_temp.pessoa(3),'gestor',true);
select pg_temp.verificar(exists(select from jsonb_array_elements(public.cid_equipa()) p where p->>'id'=pg_temp.pessoa(3)::text and (p->>'gestor')::boolean),'delegação');
select public.cid_gerir(pg_temp.pessoa(3),'ativo',false);
select pg_temp.sessao(3);
select pg_temp.verificar(not exists(select from public.registos) and not exists(select from public.profiles),'desativação em sessão aberta');
select pg_temp.rejeitar('select public.cid_estado()');
select pg_temp.sessao(8);
select pg_temp.verificar(not exists(select from public.profiles),'externo');
select pg_temp.rejeitar('select public.cid_equipa()');
select pg_temp.sessao(1);
select pg_temp.verificar((select count(*)=8 from public.profiles),'acesso global');
-- O curso inicial do RU é anterior ao RT de origem da ficha.
select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-400);
select public.cid_curso(pg_temp.pessoa(6),'rt',current_date-4);
update public.profiles set so_teleferico=true where id=pg_temp.pessoa(6);
select public.cid_curso(pg_temp.pessoa(6),'rt',p_del=>true);
select pg_temp.verificar((select not so_teleferico and curso_rt is null from public.profiles where id=pg_temp.pessoa(6)),'fim da exclusividade RT');
select public.cid_curso(pg_temp.pessoa(6),'ru',p_del=>true);
select public.cid_curso(pg_temp.pessoa(6),'ru',current_date-4);
select pg_temp.verificar((select curso_ru=current_date-4 from public.profiles where id=pg_temp.pessoa(6)),'curso sincronizado');
select public.cid_curso(pg_temp.pessoa(6),'ru',p_del=>true);
select pg_temp.verificar((select curso_ru is null from public.profiles where id=pg_temp.pessoa(6)),'curso removido');
-- Provocar uma falha depois da despromoção e confirmar a reversão da operação inteira.
reset role;
create function pg_temp.falhar_promocao() returns trigger language plpgsql as $$
begin raise exception 'Falha de ensaio na promoção'; end$$;
create trigger falhar_promocao before update on public.profiles
 for each row when (new.role='chefe_turno') execute function pg_temp.falhar_promocao();
set local role authenticated;
select pg_temp.rejeitar('select public.cid_chefe_turno(pg_temp.pessoa(4),1)');
select pg_temp.verificar((select role='chefe_turno' from public.profiles where id=pg_temp.pessoa(2)), 'chefia mantida na falha');
reset role;
drop trigger falhar_promocao on public.profiles;
set local role authenticated;
select public.cid_chefe_turno(pg_temp.pessoa(4),1);
select pg_temp.verificar((select count(*)=1 and bool_and(id=pg_temp.pessoa(4)) from public.profiles where ativo and turno_id=1 and role='chefe_turno'),'troca de chefe');
update public.profiles set ativo=false where id=pg_temp.pessoa(4);
select pg_temp.verificar((select role='chefe_turno' from public.profiles where id=pg_temp.pessoa(2)),'reposição de chefe');
select pg_temp.verificar((public.cid_backup()->'meta'->'contagens'->>'registos')::int=9,'contagem');
select public.cid_convite('preparar','teste9@cm-lisboa.pt','Teste nove');
select public.cid_convite('cancelar');
select pg_temp.sessao(9);
select pg_temp.rejeitar($$select public.cid_convite('aceitar')$$);
select pg_temp.sessao(1);
select public.cid_convite('preparar','teste9@cm-lisboa.pt','Teste nove');
reset role;
update cid_priv.convites set criado=now()-interval '25 hours';
set local role authenticated;
select pg_temp.sessao(9);
select pg_temp.rejeitar($$select public.cid_convite('aceitar')$$);
select pg_temp.sessao(1);
select public.cid_convite('preparar','teste9@cm-lisboa.pt','Teste nove');
select pg_temp.rejeitar('select public.cid_convite(''concluir'',''teste9@cm-lisboa.pt'')');
select pg_temp.verificar(cid_priv.cordas(),'titular antes de aceitar');
select pg_temp.sessao(9);
select pg_temp.verificar(not cid_priv.ativo() and not exists(select from public.registos),'conta sem perfil');
select public.cid_convite('aceitar');
select pg_temp.verificar(not cid_priv.cordas(),'aceitar não concede acesso');
select pg_temp.sessao(1);
select public.cid_convite('concluir','teste9@cm-lisboa.pt');
select pg_temp.verificar(not cid_priv.ativo(),'antiga chefia sem acesso');
select pg_temp.sessao(9);
select pg_temp.verificar(cid_priv.cordas(),'nova chefia ativa');
reset role;
