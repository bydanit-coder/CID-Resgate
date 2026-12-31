-- Efetivo: as datas documentam cursos, a chefia escolhe a participação.
begin;
set local lock_timeout='5s';
alter table public.profiles
 add column equipa_cordas boolean not null default false,
 add column equipa_rt boolean not null default false,
 add column companhia text,
 add column qualificacoes text[] not null default '{}',
 add column acompanhamento text[] not null default '{}',
 add column processos jsonb not null default '{}',
 add column versao_efetivo bigint not null default 1;
-- Preservar integralmente o âmbito dos indicadores da versão anterior.
update public.profiles set
 equipa_cordas=role in ('operacional','chefe_turno') and not so_teleferico,
 equipa_rt=curso_rt is not null,
 qualificacoes=array_remove(array[case when curso_ru is not null then 'ru' end,
   case when curso_ra is not null then 'ra' end,case when curso_rt is not null then 'rt' end],null),
 acompanhamento=array_remove(array[case when curso_ra is not null then 'ra' when curso_ru is not null then 'ru' end,
   case when curso_rt is not null then 'rt' end],null)
where role<>'chefe_cordas';
alter table public.profiles add constraint cid_efetivo_valido check (
  (not equipa_cordas or role in ('operacional','chefe_turno')) and
  (role<>'chefe_cordas' or (not equipa_rt and qualificacoes='{}')) and
  qualificacoes <@ array['ru','ra','rt'] and acompanhamento <@ qualificacoes and
  not ('ra'=any(qualificacoes) and 'ru'=any(acompanhamento))
);
revoke update(so_teleferico) on public.profiles from authenticated;
grant select(equipa_cordas,equipa_rt,companhia,qualificacoes,acompanhamento,processos,versao_efetivo) on public.profiles to authenticated;
grant insert(equipa_cordas,equipa_rt,companhia,qualificacoes,acompanhamento),
 update(equipa_cordas,equipa_rt,companhia,qualificacoes,acompanhamento) on public.profiles to authenticated;

drop trigger cid_limpar_rt on public.profiles;
drop function cid_priv.limpar_rt();
create function cid_priv.normalizar_efetivo() returns trigger language plpgsql set search_path='' as $$
declare t text; d text;
begin
 if new.role='externo' then new.equipa_cordas:=false; end if;
 new.so_teleferico:=new.equipa_rt and not new.equipa_cordas;
 if not new.equipa_rt then new.tele_posicao:=null; end if;
 if tg_op='UPDATE' then
   new.versao_efetivo:=old.versao_efetivo+1;
   foreach t in array array['ru','ra','rt'] loop
     d:=to_jsonb(new)->>('curso_'||t);
     if d is distinct from (to_jsonb(old)->>('curso_'||t)) then
       if d is not null and not (t=any(new.qualificacoes)) then
         new.qualificacoes:=array_append(new.qualificacoes,t);
         new.acompanhamento:=array_append(new.acompanhamento,t);
       end if;
       if new.processos->t->>'estado'='concluido' then
         new.processos:=new.processos-t;
       end if;
     end if;
   end loop;
 end if;
 if 'ra'=any(new.qualificacoes) then new.acompanhamento:=array_remove(new.acompanhamento,'ru'); end if;
 foreach t in array array['ru','ra','rt'] loop
   if not (t=any(new.acompanhamento)) then new.processos:=new.processos-t; end if;
 end loop;
 return new;
end $$;
revoke all on function cid_priv.normalizar_efetivo() from public,anon,authenticated;
create trigger z_efetivo before insert or update on public.profiles for each row execute function cid_priv.normalizar_efetivo();

create or replace function cid_priv.equipa() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare eu public.profiles := cid_priv.perfil();
begin
 if eu.id is null then raise exception 'Sessão sem acesso.'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'id',p.id,'numero_operacional',p.numero_operacional,'nome',p.nome,
   'role',p.role,'ativo',p.ativo,'gestor',case when eu.role='chefe_turno' then p.gestor else null end,
   'so_teleferico',p.so_teleferico,'turno_id',p.turno_id,'tem_rt',p.equipa_rt,
   'equipa_cordas',p.equipa_cordas,'equipa_rt',p.equipa_rt
 ) order by p.id),'[]'::jsonb) from public.profiles p
 where p.ativo and p.turno_id=eu.turno_id and p.role in ('chefe_turno','operacional')
 and (p.equipa_cordas or p.equipa_rt or p.id=eu.id));
end $$;

create or replace function public.fn_guard_registos() returns trigger language plpgsql security definer
 set search_path='' set timezone='Europe/Lisbon' as $$
declare especial boolean; p public.profiles;
begin
 if auth.uid() is null then return new; end if;
 if new.realizado_em>current_date then raise exception 'A data do registo não pode ser futura.'; end if;
 select * into p from public.profiles where id=new.user_id and ativo for share;
 if not found then raise exception 'Ficha indisponível.'; end if;
 select m.especial into especial from public.manobras m where m.id=new.manobra_id;
 if especial then
   if not p.equipa_rt then raise exception 'O operacional não integra o dispositivo de teleférico.'; end if;
   if new.posicao is null or new.posicao not in (1,2,3,4) then raise exception 'Posição inválida.'; end if;
 else
   if not p.equipa_cordas then raise exception 'O operacional não integra a equipa de cordas.'; end if;
   new.posicao:=null;
 end if;
 return new;
end $$;

-- A falta de RU não bloqueia a introdução do RA ou RT. Quando conhecidas, as datas
-- iniciais continuam a respeitar a ordem dos cursos. RA dispensa revalidações RU.
create or replace function cid_priv.validar_curso() returns trigger
 language plpgsql security definer set search_path='' as $$
declare alvo uuid; curso text; ignorar bigint; anterior date; inicial_ru date; inicial_esp date; ficha public.profiles;
begin
 if tg_op='DELETE' then alvo:=old.user_id; curso:=old.tipo;
 else alvo:=new.user_id; curso:=new.tipo; end if;
 select * into ficha from public.profiles where id=alvo for update;
 if not found and tg_op='DELETE' then return old; end if;
 if tg_op<>'INSERT' then
   ignorar:=old.id;
   if exists(select from public.cursos_historico h where h.user_id=alvo and h.tipo=curso
      and (h.data,h.id)>(old.data,old.id)) then raise exception 'Só a data ativa pode ser alterada.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 select max(h.data) filter(where h.tipo=curso), min(h.data) filter(where h.tipo='ru'),
   min(h.data) filter(where h.tipo in ('ra','rt')) into anterior,inicial_ru,inicial_esp
   from public.cursos_historico h where h.user_id=alvo and h.id is distinct from ignorar;
 if new.data is null or new.data>(now() at time zone 'Europe/Lisbon')::date then raise exception 'Data inválida ou futura.'; end if;
 if anterior is not null then
   if tg_op='INSERT' and curso='ru' and 'ra'=any(ficha.qualificacoes) then raise exception 'Com RA não se revalida o RU.'; end if;
   if new.data<=anterior then raise exception 'A renovação deve ser posterior à data anterior.'; end if;
 elsif curso='ru' and new.data>inicial_esp then
   raise exception 'O RU inicial tem de preceder ou coincidir com o primeiro RA ou RT.';
 elsif curso<>'ru' and new.data<inicial_ru then raise exception 'Data anterior ao RU inicial.'; end if;
 return new;
end $$;

create function cid_priv.processo(p_uid uuid,p_tipo text,p_estado text,p_prevista date,p_versao bigint)
 returns void language plpgsql security definer set search_path='' as $$
declare ficha public.profiles;
begin
 if cid_priv.cordas() is not true then raise exception 'Sem permissão.'; end if;
 select * into ficha from public.profiles where id=p_uid and ativo for update;
 if not found or p_versao is distinct from ficha.versao_efetivo then raise exception 'Ficha alterada. Atualiza antes de continuar.'; end if;
 if p_tipo is null or not p_tipo=any(ficha.acompanhamento) or p_estado is null
   or p_estado not in ('pendente','proposto','agendado','nao_realizado') then raise exception 'Processo inválido.'; end if;
 if p_estado='agendado' and (p_prevista is null or p_prevista<(now() at time zone 'Europe/Lisbon')::date)
   then raise exception 'Indica uma data prevista de hoje em diante.'; end if;
 update public.profiles set processos=jsonb_set(processos,array[p_tipo],jsonb_build_object(
   'estado',p_estado,'prevista',case when p_estado='agendado' then p_prevista end)) where id=p_uid;
end $$;
create function public.cid_processo(p_uid uuid,p_tipo text,p_estado text,p_prevista date,p_versao bigint)
 returns void language sql security invoker set search_path='' as $$
 select cid_priv.processo(p_uid,p_tipo,p_estado,p_prevista,p_versao)
$$;
revoke all on function cid_priv.processo(uuid,text,text,date,bigint),public.cid_processo(uuid,text,text,date,bigint) from public,anon;
grant execute on function cid_priv.processo(uuid,text,text,date,bigint),public.cid_processo(uuid,text,text,date,bigint) to authenticated;

CREATE OR REPLACE FUNCTION cid_priv.curso(p_uid uuid, p_tipo text, p_data date, p_nota text, p_del boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare anterior date; renovar boolean;
begin
 if not cid_priv.cordas() then raise exception 'Sem permissão.'; end if;
 if p_tipo is null or p_tipo not in ('ra','ru','rt') then raise exception 'Curso desconhecido.'; end if;
 perform 1 from public.profiles where id=p_uid for update;
 if not found then raise exception 'Ficha indisponível.'; end if;
 if p_del is not true then
   renovar:=exists(select from public.cursos_historico where user_id=p_uid and tipo=p_tipo)
     or coalesce(p_nota='Revalidação',false);
   if renovar and p_tipo='ru' and exists(select from public.profiles where id=p_uid and 'ra'=any(qualificacoes))
     then raise exception 'Com RA não se revalida o RU.'; end if;
   perform public.fn_add_curso(p_uid,p_tipo,p_data,p_nota);
   if renovar then
     update public.profiles set processos=jsonb_set(processos,array[p_tipo],jsonb_build_object(
      'estado','concluido','data',p_data)) where id=p_uid and p_tipo=any(acompanhamento);
   end if;
   return;
 end if;
 delete from public.cursos_historico where id=(select id from public.cursos_historico
   where user_id=p_uid and tipo=p_tipo order by data desc,id desc limit 1);
 if not found then raise exception 'Curso sem histórico.'; end if;
 select max(data) into anterior from public.cursos_historico where user_id=p_uid and tipo=p_tipo;
 if p_tipo='ru' then update public.profiles set curso_ru=anterior where id=p_uid;
 elsif p_tipo='ra' then update public.profiles set curso_ra=anterior where id=p_uid;
 else update public.profiles set curso_rt=anterior where id=p_uid; end if;
end $function$;
-- A reativação ou mudança de turno de uma ficha só para cursos
-- não lhe pode atribuir automaticamente uma chefia.
create or replace function public.fn_normalizar_chefia_turno(v_turno integer) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if cid_priv.cordas() is not true then raise exception 'Sem permissão.'; end if;
 if not exists (select from public.profiles where turno_id=v_turno and ativo and role='chefe_turno') then
   update public.profiles set role='chefe_turno' where id=(
      select id from public.profiles where turno_id=v_turno and ativo and role='operacional'
      and (equipa_cordas or equipa_rt)
      order by numero_operacional::integer nulls last limit 1);
 end if;
end $$;
revoke all on function public.fn_normalizar_chefia_turno(integer) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
