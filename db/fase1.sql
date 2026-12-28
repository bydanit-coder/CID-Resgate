-- CID-Resgate | fase 1 | PostgreSQL 17. Aplicar uma vez, em conjunto com o cliente.
-- A transação falha se a estrutura de partida divergir. Não expor cid_priv na API.
begin;
set local lock_timeout = '5s';
create schema cid_priv;
revoke all on schema cid_priv from public, anon, authenticated;
grant usage on schema cid_priv to authenticated;
alter default privileges in schema cid_priv revoke execute on functions from public;

alter view public.v_ultimo_registo set (security_invoker = true);
revoke all on public.profiles, public.registos, public.auditoria, public.manobras,
 public.operacional_manobra, public.teleferico_externos, public.turnos, public.cursos_historico,
 public.v_ultimo_registo from public, anon, authenticated;
grant select on public.profiles, public.registos, public.auditoria, public.manobras,
 public.operacional_manobra, public.teleferico_externos, public.turnos, public.cursos_historico,
 public.v_ultimo_registo to authenticated;
grant insert,update on public.profiles, public.manobras to authenticated;
grant insert(user_id,manobra_id,realizado_em,posicao,criado_por),delete on public.registos to authenticated;
grant update(data) on public.cursos_historico to authenticated;

-- Só a inserção de registos precisa de uma sequência acessível pelo cliente.
do $$
declare t text; seq regclass;
begin
 foreach t in array array['registos','turnos','auditoria','cursos_historico'] loop
   seq:=pg_get_serial_sequence('public.'||t,'id')::regclass;
   if seq is not null then
     execute format('revoke all on sequence %s from public,anon,authenticated',seq);
     if t='registos' then execute format('grant usage on sequence %s to authenticated',seq); end if;
   end if;
 end loop;
end $$;
alter function public.fn_guard_registos() set timezone='Europe/Lisbon';

-- Remover permissões implícitas apenas dos objetos da aplicação.
do $$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
  and p.proname in ('fn_add_curso','fn_del_curso','fn_auditar','fn_curso_ativo','fn_guard_profiles',
   'fn_guard_profiles_insert','fn_guard_registos','fn_normalizar_chefia_turno','fn_numero_disponivel',
   'fn_sync_curso_ativo','is_chefe_turno','is_cordas','is_gestor','my_turno_id','transferir_gestao_v2')
 loop execute format('revoke execute on function %s from public,anon,authenticated',f); end loop;
end $$;
alter function public.fn_curso_ativo(text,uuid) set search_path = '';
drop policy "auditoria_leitura_cordas" on public.auditoria;
drop policy "Histórico: escrita (chefe_cordas)" on public.cursos_historico;
drop policy "Histórico: leitura" on public.cursos_historico;
drop policy "manobras_escrita_cordas" on public.manobras;
drop policy "manobras_leitura" on public.manobras;
drop policy "om_leitura" on public.operacional_manobra;
drop policy "profiles_insert" on public.profiles;
drop policy "profiles_leitura" on public.profiles;
drop policy "profiles_update_chefe" on public.profiles;
drop policy "profiles_update_cordas" on public.profiles;
drop policy "registos_delete" on public.registos;
drop policy "registos_insert" on public.registos;
drop policy "registos_leitura" on public.registos;
drop policy "registos_update_cordas" on public.registos;
drop policy "te_leitura" on public.teleferico_externos;
drop policy "t_sel_anon" on public.turnos;
drop policy "t_sel_auth" on public.turnos;

-- Nenhum papel é inferido a partir de metadados editáveis do utilizador.
create function cid_priv.perfil() returns public.profiles language sql stable security definer
 set search_path='' as $$
 select p from public.profiles p where p.id=auth.uid() and p.ativo
 and (p.role='chefe_cordas' or (p.role in ('chefe_turno','operacional') and p.turno_id is not null))
$$;
create function cid_priv.cordas() returns boolean language sql stable security definer
 set search_path='' as $$select coalesce((cid_priv.perfil()).role='chefe_cordas',false)$$;
create function cid_priv.ativo() returns boolean language sql stable security definer
 set search_path='' as $$select (cid_priv.perfil()).id is not null$$;
create function cid_priv.alvo(alvo uuid, gestao boolean) returns boolean language sql stable security definer
 set search_path='' as $$
 select exists (select 1 from cid_priv.perfil() eu join public.profiles p on p.id=alvo
  where eu.role='chefe_cordas' or (p.turno_id=eu.turno_id and p.ativo
  and p.role in ('operacional','chefe_turno') and
  ((not gestao and p.id=eu.id) or eu.role='chefe_turno' or eu.gestor)))
$$;

alter table public.profiles enable row level security;
alter table public.registos enable row level security;
alter table public.manobras enable row level security;
alter table public.turnos enable row level security;
alter table public.cursos_historico enable row level security;
alter table public.auditoria enable row level security;
alter table public.operacional_manobra enable row level security;
alter table public.teleferico_externos enable row level security;

create policy cid_perfil on public.profiles for select to authenticated
 using ((select cid_priv.cordas()) or (id=(select auth.uid()) and (select cid_priv.ativo())));
create policy cid_novo on public.profiles for insert to authenticated
 with check ((select cid_priv.cordas()) and role in ('operacional','externo'));
create policy cid_editar on public.profiles for update to authenticated
 using ((select cid_priv.cordas()) and role<>'chefe_cordas')
 with check ((select cid_priv.cordas()) and role in ('operacional','externo','chefe_turno'));
create policy cid_ler on public.registos for select to authenticated using (cid_priv.alvo(user_id,false));
create policy cid_inserir on public.registos for insert to authenticated
 with check (cid_priv.alvo(user_id,false) and criado_por=(select auth.uid())
 and exists(select from public.manobras m where m.id=manobra_id and m.ativo));
create policy cid_eliminar on public.registos for delete to authenticated using (cid_priv.alvo(user_id,true));
create policy cid_m on public.manobras for select to authenticated using ((select cid_priv.ativo()));
create policy cid_m_nova on public.manobras for insert to authenticated with check ((select cid_priv.cordas()) and not especial);
create policy cid_m_editar on public.manobras for update to authenticated
 using ((select cid_priv.cordas()) and not especial) with check ((select cid_priv.cordas()) and not especial);
create policy cid_turnos on public.turnos for select to authenticated using ((select cid_priv.ativo()));
create policy cid_hist on public.cursos_historico for select to authenticated
 using ((select cid_priv.cordas()) or ((select cid_priv.ativo()) and user_id=(select auth.uid())));
create policy cid_hist_data on public.cursos_historico for update to authenticated
 using ((select cid_priv.cordas())) with check ((select cid_priv.cordas()) and data<=(now() at time zone 'Europe/Lisbon')::date);
create policy cid_aud on public.auditoria for select to authenticated using ((select cid_priv.cordas()));
create policy cid_om on public.operacional_manobra for select to authenticated using ((select cid_priv.cordas()));
create policy cid_ext on public.teleferico_externos for select to authenticated using ((select cid_priv.cordas()));

-- Projeção mínima da equipa, sem contactos, datas de cursos nem histórico individual de terceiros.
create function cid_priv.equipa() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare eu public.profiles := cid_priv.perfil();
begin
 if eu.id is null then raise exception 'Sessão sem acesso.'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'id',p.id,'numero_operacional',p.numero_operacional,'nome',p.nome,
   'role',p.role,'ativo',p.ativo,'gestor',case when eu.role='chefe_turno' then p.gestor else null end,
   'so_teleferico',p.so_teleferico,'turno_id',p.turno_id,'tem_rt',p.curso_rt is not null
 ) order by p.id),'[]'::jsonb) from public.profiles p
 where p.ativo and p.turno_id=eu.turno_id and p.role in ('chefe_turno','operacional'));
end $$;
create function public.cid_equipa() returns jsonb language sql stable security invoker
 set search_path='' as $$select cid_priv.equipa()$$;

-- Uma fotografia dos últimos treinos por posição. A aplicação calcula o último por manobra.
create function cid_priv.estado() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare eu public.profiles := cid_priv.perfil();
begin
 if eu.id is null then raise exception 'Sessão sem acesso.'; end if;
 return (select coalesce(jsonb_agg(s),'[]'::jsonb) from (
  select r.user_id,r.manobra_id,r.posicao,max(r.realizado_em) as realizado_em
  from public.registos r join public.profiles p on p.id=r.user_id
  join public.manobras m on m.id=r.manobra_id and m.ativo
  where p.ativo and (eu.role='chefe_cordas' or (p.turno_id=eu.turno_id and p.role in ('operacional','chefe_turno')))
  group by r.user_id,r.manobra_id,r.posicao) s);
end $$;
create function public.cid_estado() returns jsonb language sql stable security invoker
 set search_path='' as $$select cid_priv.estado()$$;

-- Operações limitadas para a chefia do turno. Um gestor delegado não delega nem desativa.
create function cid_priv.gerir(p_uid uuid,p_acao text,p_valor boolean) returns void
 language plpgsql security definer set search_path='' as $$
declare eu public.profiles := cid_priv.perfil();
begin
 if eu.role is distinct from 'chefe_turno' or p_uid=eu.id or p_valor is null
  or not exists(select from public.profiles where id=p_uid and role='operacional' and ativo
     and turno_id=eu.turno_id for update) then raise exception 'Sem permissão.'; end if;
 if p_acao='gestor' then update public.profiles set gestor=p_valor where id=p_uid;
 elsif p_acao='ativo' and not p_valor then update public.profiles set ativo=false,gestor=false where id=p_uid;
 else raise exception 'Ação inválida.'; end if;
end $$;
create function public.cid_gerir(p_uid uuid,p_acao text,p_valor boolean) returns void
 language sql security invoker set search_path='' as $$select cid_priv.gerir(p_uid,p_acao,p_valor)$$;

-- Esta relação tem uma chave composta, sem coluna id.
create function cid_priv.auditar_atribuicao() returns trigger
 language plpgsql security definer set search_path='' as $$
declare antes jsonb; depois jsonb; chave jsonb;
begin
 if tg_op<>'INSERT' then antes:=to_jsonb(old); end if;
 if tg_op<>'DELETE' then depois:=to_jsonb(new); end if;
 chave:=coalesce(depois,antes);
 insert into public.auditoria(tabela,operacao,registo_id,dados_antigos,dados_novos,user_id,user_numero)
 values(tg_table_name,tg_op,(chave->>'user_id')||'/'||(chave->>'manobra_id'),antes,depois,auth.uid(),
   (select coalesce(p.numero_operacional,p.nome) from public.profiles p where p.id=auth.uid()));
 return null;
end $$;
drop trigger if exists tr_aud_operacional_manobra on public.operacional_manobra;
create trigger tr_aud_operacional_manobra after insert or update or delete on public.operacional_manobra
 for each row execute function cid_priv.auditar_atribuicao();

-- Retirar o último curso RT não pode deixar o operacional sem manobras disponíveis.
create function cid_priv.limpar_rt() returns trigger language plpgsql set search_path='' as $$
begin
 if new.curso_rt is null then new.so_teleferico:=false; new.tele_posicao:=null; end if;
 return new;
end $$;
create trigger cid_limpar_rt before update of curso_rt on public.profiles
 for each row execute function cid_priv.limpar_rt();

-- Envolver apenas as funções necessárias à interface.
create function cid_priv.curso(p_uid uuid,p_tipo text,p_data date,p_nota text,p_del boolean)
 returns void language plpgsql security definer set search_path='' as $$
begin
 if not cid_priv.cordas() then raise exception 'Sem permissão.'; end if;
 if p_del then perform public.fn_del_curso(p_uid,p_tipo);
 elsif p_data is not null and p_data<=(now() at time zone 'Europe/Lisbon')::date then
   perform public.fn_add_curso(p_uid,p_tipo,p_data,p_nota);
 else raise exception 'Data inválida.'; end if;
end $$;
create function public.cid_curso(p_uid uuid,p_tipo text,p_data date default null,p_nota text default null,p_del boolean default false)
 returns void language sql security invoker set search_path='' as $$select cid_priv.curso(p_uid,p_tipo,p_data,p_nota,p_del)$$;
create function public.cid_numero_disponivel(p_numero text) returns boolean language sql stable security invoker
 set search_path='' as $$select cid_priv.cordas() and not exists(select from public.profiles where ativo and numero_operacional=p_numero)$$;

-- A chefia é trocada numa só transação, com bloqueio do turno e nova validação.
create function cid_priv.chefe_turno(p_uid uuid,p_turno integer) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if not cid_priv.cordas() then raise exception 'Sem permissão.'; end if;
 perform 1 from public.turnos where id=p_turno for update;
 if not found or not exists(select from public.profiles where id=p_uid and turno_id=p_turno
  and ativo and role='operacional' for update) then raise exception 'Atualize o turno antes de continuar.'; end if;
 update public.profiles set role='operacional',gestor=false where turno_id=p_turno and role='chefe_turno';
 update public.profiles set role='chefe_turno',gestor=false where id=p_uid;
 if not found then raise exception 'Troca incompleta.'; end if;
end $$;
create function public.cid_chefe_turno(p_uid uuid,p_turno integer) returns void
 language sql security invoker set search_path='' as $$select cid_priv.chefe_turno(p_uid,p_turno)$$;

-- Uma delegação é local ao turno. Reativar uma conta não repõe poderes antigos.
create function cid_priv.limitar_gestao() returns trigger language plpgsql set search_path='' as $$
begin
 if new.turno_id is distinct from old.turno_id or new.ativo is distinct from old.ativo then
   new.gestor:=false;
   if new.role='chefe_turno' then new.role:='operacional'; end if;
 end if;
 return new;
end $$;
create trigger cid_limitar_gestao before update of turno_id,ativo on public.profiles
 for each row execute function cid_priv.limitar_gestao();

create function cid_priv.repor_chefias() returns trigger language plpgsql security definer set search_path='' as $$
declare t integer;
begin
 if not cid_priv.cordas() or (old.turno_id is not distinct from new.turno_id and old.ativo=new.ativo) then return new; end if;
 for t in select id from public.turnos where id in (old.turno_id,new.turno_id) order by id for update loop
  perform public.fn_normalizar_chefia_turno(t);
 end loop;
 return new;
end $$;
create trigger cid_repor_chefias after update of turno_id,ativo on public.profiles
 for each row execute function cid_priv.repor_chefias();

-- Convite em duas etapas. O destinatário confirma na sua sessão, o titular conclui na dele.
create table cid_priv.convites (
 titular uuid primary key references auth.users(id) on delete cascade,
 destino uuid not null unique references auth.users(id) on delete cascade,
 email text not null, nome text not null, aceite boolean not null default false,
 criado timestamptz not null default now(), check (destino<>titular)
);
revoke all on cid_priv.convites from public,anon,authenticated;
alter table cid_priv.convites enable row level security;
create function cid_priv.convite(p_acao text,p_email text,p_nome text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); alvo uuid; pedido cid_priv.convites; e text:=lower(btrim(p_email));
begin
 if uid is null then raise exception 'Inicie sessão.'; end if;
 if p_acao='estado' then
   select * into pedido from cid_priv.convites where (titular=uid or destino=uid) and criado>now()-interval '24 hours';
   if not found then return '{}'::jsonb; end if;
   return jsonb_build_object('receber',pedido.destino=uid,'email',pedido.email,'nome',pedido.nome,'aceite',pedido.aceite);
 end if;
 if p_acao='aceitar' then
   update cid_priv.convites c set aceite=true from auth.users u
    where c.destino=uid and c.destino=u.id and lower(u.email)=c.email and u.email_confirmed_at is not null
    and u.deleted_at is null and c.criado>now()-interval '24 hours';
   if not found then raise exception 'Convite inválido ou conta por confirmar.'; end if;
   return '{}'::jsonb;
 end if;
 if not cid_priv.cordas() then raise exception 'Sem permissão.'; end if;
 perform 1 from public.profiles where id=uid and ativo and role='chefe_cordas' for update;
 if not found then raise exception 'Chefia alterada.'; end if;
 if p_acao='cancelar' then delete from cid_priv.convites where titular=uid; return '{}'::jsonb; end if;
 if p_acao='preparar' then
   if e is null or e !~ '^[a-z0-9]+([.-][a-z0-9]+)*@cm-lisboa[.]pt$' or length(btrim(coalesce(p_nome,'')))<2
     then raise exception 'Nome ou endereço inválido.'; end if;
   select id into strict alvo from auth.users where lower(email)=e and deleted_at is null;
   if alvo=uid or exists(select from public.profiles where id=alvo and (ativo or numero_operacional is not null))
    then raise exception 'Escolha uma conta sem perfil operacional ou chefia ativa.'; end if;
   delete from cid_priv.convites where criado<=now()-interval '24 hours';
   insert into cid_priv.convites(titular,destino,email,nome) values(uid,alvo,e,btrim(p_nome));
   return '{}'::jsonb;
 end if;
 if p_acao='concluir' then
   select * into pedido from cid_priv.convites where titular=uid and aceite and criado>now()-interval '24 hours' and email=e for update;
   if not found then raise exception 'Aguarde a aceitação do sucessor.'; end if;
   perform 1 from auth.users where id=pedido.destino and lower(email)=e and email_confirmed_at is not null and deleted_at is null for update;
   if not found or exists(select from public.profiles where id=pedido.destino and (ativo or numero_operacional is not null) for update)
     then raise exception 'A conta de destino mudou.'; end if;
   perform public.transferir_gestao_v2(pedido.email,pedido.nome,pedido.destino);
   if not exists(select from public.profiles where id=pedido.destino and ativo and role='chefe_cordas')
      or exists(select from public.profiles where id=uid and ativo) then raise exception 'Transferência incompleta.'; end if;
   delete from cid_priv.convites where titular=uid;
   return '{}'::jsonb;
 end if;
 raise exception 'Operação inválida.';
end $$;
create function public.cid_convite(p_acao text,p_email text default null,p_nome text default null)
 returns jsonb language sql security invoker set search_path='' as $$select cid_priv.convite(p_acao,p_email,p_nome)$$;

-- Uma única transação de leitura. Só são exportadas tabelas públicas da aplicação.
create function public.cid_backup() returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare tabela text; linhas jsonb; total bigint; dados jsonb:='{}'; contagens jsonb:='{}';
begin
 if not cid_priv.cordas() then raise exception 'Sem permissão.'; end if;
 foreach tabela in array array['turnos','manobras','profiles','operacional_manobra','teleferico_externos','cursos_historico','auditoria','registos']
 loop
   execute format('select count(*) from public.%I',tabela) into total;
   execute format('select coalesce(jsonb_agg(t),''[]''::jsonb) from public.%I t',tabela) into linhas;
   if jsonb_array_length(linhas)<>total then raise exception 'Cópia incompleta.'; end if;
   contagens:=contagens||jsonb_build_object(tabela,total);
   dados:=dados||jsonb_build_object(tabela,linhas);
 end loop;
 return dados||jsonb_build_object('meta',jsonb_build_object('versao',2,'gerado_em',now(),'contagens',contagens));
end $$;

revoke all on all functions in schema cid_priv from public,anon,authenticated;
grant execute on function cid_priv.ativo(),cid_priv.cordas(),cid_priv.alvo(uuid,boolean),
 cid_priv.equipa(),cid_priv.estado(),cid_priv.gerir(uuid,text,boolean),
 cid_priv.curso(uuid,text,date,text,boolean),cid_priv.chefe_turno(uuid,integer),
 cid_priv.convite(text,text,text) to authenticated;
do $$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
  and p.proname in ('cid_equipa','cid_estado','cid_gerir','cid_curso','cid_numero_disponivel',
   'cid_chefe_turno','cid_convite','cid_backup')
 loop
  execute format('revoke execute on function %s from public,anon',f);
  execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
