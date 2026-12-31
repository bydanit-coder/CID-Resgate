-- Mantém a decisão anterior, inclusive «não integra», sem reescrever fichas nem auditoria.
begin;
set local lock_timeout='5s';
alter table public.profiles add column cordas_definido boolean not null default true;
alter table public.profiles alter column cordas_definido set default false;
alter table public.profiles add constraint cid_cordas_decidido check (not equipa_cordas or cordas_definido);
grant select(cordas_definido) on public.profiles to authenticated;
revoke insert(equipa_cordas),update(equipa_cordas) on public.profiles from authenticated;

-- Mudanças de contexto invalidam a escolha do turno anterior. A reativação no
-- mesmo turno conserva a decisão. O dispositivo externo continua independente.
create function cid_priv.mudanca_turno() returns trigger
 language plpgsql set search_path='' as $$
begin
 if new.turno_id is distinct from old.turno_id
    or (new.role='externo') is distinct from (old.role='externo') then
   new.equipa_cordas:=false;
   new.cordas_definido:=false;
 end if;
 return new;
end $$;
revoke all on function cid_priv.mudanca_turno() from public,anon,authenticated;
create trigger cid_mudanca_turno before update on public.profiles
 for each row execute function cid_priv.mudanca_turno();

-- Um chefe só decide no próprio turno. Os dois identificadores são de fichas,
-- nunca de contas. Bloquear também a chefia para detetar transferências concorrentes.
create function cid_priv.decidir_cordas(p_uid uuid,p_incluir boolean,p_versao bigint)
 returns void language plpgsql security definer set search_path='' as $$
declare eu public.profiles:=cid_priv.perfil();
begin
 if eu.role is distinct from 'chefe_turno' or eu.turno_id is null or p_incluir is null
    or p_versao is null then raise exception 'Sem permissão.'; end if;
 perform 1 from public.profiles where id in (eu.id,p_uid) and turno_id=eu.turno_id
    and ativo and role in ('chefe_turno','operacional') order by id for update;
 if not exists(select from public.profiles where id=eu.id and auth_id=auth.uid() and ativo
    and turno_id=eu.turno_id and role='chefe_turno') then raise exception 'Sem permissão.'; end if;
 update public.profiles set equipa_cordas=p_incluir,cordas_definido=true
   where id=p_uid and ativo and turno_id=eu.turno_id and role in ('operacional','chefe_turno')
     and versao_efetivo=p_versao;
 if not found then raise exception 'Atualiza a ficha e confirma o turno.'; end if;
end $$;
create function public.cid_decidir_cordas(p_uid uuid,p_incluir boolean,p_versao bigint)
 returns void language sql security invoker set search_path='' as $$
 select cid_priv.decidir_cordas(p_uid,p_incluir,p_versao)
$$;
revoke all on function cid_priv.decidir_cordas(uuid,boolean,bigint),public.cid_decidir_cordas(uuid,boolean,bigint) from public,anon,authenticated;
grant execute on function cid_priv.decidir_cordas(uuid,boolean,bigint),public.cid_decidir_cordas(uuid,boolean,bigint) to authenticated;

-- Chefia e gestores precisam do efetivo completo para registar treinos. O
-- restante turno só recebe a lista de participantes e a própria ficha.
create or replace function cid_priv.equipa() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare eu public.profiles := cid_priv.perfil();
begin
 if eu.id is null then raise exception 'Sessão sem acesso.'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'id',p.id,'numero_operacional',p.numero_operacional,'nome',p.nome,
   'role',p.role,'ativo',p.ativo,'gestor',case when eu.role='chefe_turno' then p.gestor else null end,
   'so_teleferico',p.so_teleferico,'turno_id',p.turno_id,'tem_rt',p.equipa_rt,
   'equipa_cordas',p.equipa_cordas,'equipa_rt',p.equipa_rt,'cordas_definido',p.cordas_definido
 ) || case when eu.role='chefe_turno' then jsonb_build_object(
   'versao_efetivo',p.versao_efetivo,'tem_conta',p.auth_id is not null,
   'tem_curso_cordas',p.qualificacoes && array['ru','ra'])
   else '{}'::jsonb end order by p.id),'[]'::jsonb) from public.profiles p
 where p.ativo and p.turno_id=eu.turno_id and p.role in ('chefe_turno','operacional')
 and (eu.role='chefe_turno' or eu.gestor or p.equipa_cordas or p.equipa_rt or p.id=eu.id));
end $$;

-- Um treino pontual de cordas não muda a decisão de prontidão.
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
   if p.role not in ('operacional','chefe_turno') or p.turno_id is null then
     raise exception 'O treino de cordas exige um operacional ativo da CID.';
   end if;
   new.posicao:=null;
 end if;
 return new;
end $$;
notify pgrst,'reload schema';
commit;
