-- O gestor já recebe todo o efetivo do próprio turno para o registo em lote.
-- Só acrescenta a indicação booleana de RU/RA, sem datas nem alteração dos acessos.
begin;
set local lock_timeout='5s';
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
   'versao_efetivo',p.versao_efetivo,'tem_conta',p.auth_id is not null)
   else '{}'::jsonb end || case when eu.role='chefe_turno' or eu.gestor then jsonb_build_object(
   'tem_curso_cordas',p.qualificacoes && array['ru','ra']) else '{}'::jsonb end order by p.id),'[]'::jsonb) from public.profiles p
 where p.ativo and p.turno_id=eu.turno_id and p.role in ('chefe_turno','operacional')
 and (eu.role='chefe_turno' or eu.gestor or p.equipa_cordas or p.equipa_rt or p.id=eu.id));
end $$;

notify pgrst,'reload schema';
commit;
