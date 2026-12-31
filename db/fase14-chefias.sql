begin;
-- A interface anterior anunciava a substituição da chefia. Não executar essa
-- ação em clientes antigos: a nova decisão é explícita e não altera colegas.
create or replace function cid_priv.chefe_turno(p_uid uuid,p_turno integer) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if cid_priv.cordas() is not true then raise exception 'Sem permissão.'; end if;
 raise exception 'Atualiza a aplicação para gerir as chefias do turno.';
end $$;

create function cid_priv.definir_chefia_turno(p_uid uuid,p_turno integer,p_incluir boolean,p_versao bigint)
returns void language plpgsql security definer set search_path='' as $$
declare alvo public.profiles;
begin
 if cid_priv.cordas() is not true then raise exception 'Sem permissão.'; end if;
 if p_incluir is null or p_versao is null then raise exception 'Atualiza a ficha.'; end if;
 perform 1 from public.turnos where id=p_turno for update;
 if not found then raise exception 'Turno inválido.'; end if;
 select * into alvo from public.profiles
 where id=p_uid and turno_id=p_turno and ativo
 and role in ('operacional','chefe_turno') for update;
 if not found or alvo.versao_efetivo is distinct from p_versao
 then raise exception 'Atualiza a ficha antes de continuar.'; end if;
 if p_incluir then
   if alvo.role<>'operacional' then raise exception 'Atualiza a ficha antes de continuar.'; end if;
   update public.profiles set role='chefe_turno',gestor=false where id=alvo.id;
 else
   if alvo.role<>'chefe_turno' then raise exception 'Atualiza a ficha antes de continuar.'; end if;
   if not exists(select 1 from public.profiles where turno_id=p_turno and ativo
      and role='chefe_turno' and id<>alvo.id)
   then raise exception 'Nomeia outro chefe antes de retirar a última chefia do turno.'; end if;
   -- Uma ficha nomeada mas ainda sem acesso não substitui a última conta utilizável.
   if exists(select from auth.users u where u.id=alvo.auth_id and u.deleted_at is null
       and u.email_confirmed_at is not null and lower(u.email)=lower(alvo.email))
     and not exists(select from public.profiles p join auth.users u on u.id=p.auth_id
       where p.turno_id=p_turno and p.ativo and p.role='chefe_turno' and p.id<>alvo.id
       and u.deleted_at is null and u.email_confirmed_at is not null and lower(u.email)=lower(p.email))
   then raise exception 'Confirma o acesso de outro chefe antes de retirar a última chefia com acesso.'; end if;
   update public.profiles set role='operacional',gestor=false where id=alvo.id;
 end if;
end $$;

create function public.cid_definir_chefia_turno(p_uid uuid,p_turno integer,p_incluir boolean,p_versao bigint)
returns void language sql security invoker set search_path='' as $$
 select cid_priv.definir_chefia_turno(p_uid,p_turno,p_incluir,p_versao)
$$;
revoke all on function cid_priv.definir_chefia_turno(uuid,integer,boolean,bigint),
 public.cid_definir_chefia_turno(uuid,integer,boolean,bigint) from public,anon;
grant execute on function cid_priv.definir_chefia_turno(uuid,integer,boolean,bigint),
 public.cid_definir_chefia_turno(uuid,integer,boolean,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
