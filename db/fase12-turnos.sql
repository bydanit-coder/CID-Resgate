-- R12: toda a qualificação RT de um membro ativo da CID implica integração no teleférico.
-- Os eventos de atualização normais registam a mudança a partir desta data;
-- não reescrever os retratos históricos, cursos, registos ou contas.
begin;
set local lock_timeout='5s';
create or replace function cid_priv.normalizar_efetivo() returns trigger language plpgsql set search_path='' as $$
declare t text; d text;
begin
 if new.role='externo' then new.equipa_cordas:=false; end if;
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
 -- A adesão é automática apenas para operacionais ativos da CID com RT.
 if new.ativo and new.role in ('operacional','chefe_turno') and new.turno_id is not null
    and 'rt'=any(new.qualificacoes) then new.equipa_rt:=true; end if;
 new.so_teleferico:=new.equipa_rt and not new.equipa_cordas;
 if not new.equipa_rt then new.tele_posicao:=null; end if;
 if 'ra'=any(new.qualificacoes) then new.acompanhamento:=array_remove(new.acompanhamento,'ru'); end if;
 foreach t in array array['ru','ra','rt'] loop
   if not (t=any(new.acompanhamento)) then new.processos:=new.processos-t; end if;
 end loop;
 return new;
end $$;
revoke all on function cid_priv.normalizar_efetivo() from public,anon,authenticated;
update public.profiles set equipa_rt=true
where ativo and role in ('operacional','chefe_turno') and turno_id is not null
  and 'rt'=any(qualificacoes) and not equipa_rt;
alter table public.profiles add constraint cid_rt_interno_automatico check(
  not (ativo and role in ('operacional','chefe_turno') and turno_id is not null
    and 'rt'=any(qualificacoes)) or equipa_rt);
notify pgrst,'reload schema';
commit;
