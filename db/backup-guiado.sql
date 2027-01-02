-- R15. Leitura consistente. A aplicação não recebe segredos de Auth nem convites de transferência.
begin;
create function cid_priv.copia_guiada() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
declare
 t text; nomes text[]:=array['public.turnos','public.manobras','public.profiles',
 'public.operacional_manobra','public.teleferico_externos','public.cursos_historico',
 'public.registos','public.auditoria','cid_priv.vinculos','cid_priv.rp_origem',
 'cid_priv.rp_eventos','cid_priv.rp_arquivo'];
 dados jsonb:='{}'; contagens jsonb:='{}'; proximos jsonb:='{}';
 linhas jsonb; total bigint; seq regclass; proximo numeric;
begin
 if cid_priv.cordas() is not true or not exists(
   select from jsonb_array_elements(auth.jwt()->'amr') m
   where m->>'method'='password' and (m->>'timestamp')::numeric
    between extract(epoch from now())-300 and extract(epoch from now())+30
 ) then raise exception 'Confirme a palavra-passe da chefia.' using errcode='42501'; end if;
 if exists(select from pg_catalog.pg_tables where schemaname in ('public','cid_priv')
    and (schemaname||'.'||tablename)<>all(nomes) and not (schemaname='cid_priv' and tablename='convites'))
 then raise exception 'Rever âmbito da cópia.'; end if;
 foreach t in array nomes loop
   execute format('select count(*),coalesce(jsonb_agg(x),''[]''::jsonb) from %s x',t::regclass)
    into total,linhas;
   if jsonb_array_length(linhas)<>total then raise exception 'Cópia incompleta.'; end if;
   dados:=dados||jsonb_build_object(t,linhas);
   contagens:=contagens||jsonb_build_object(t,total);
   if t in ('public.turnos','public.registos','public.auditoria','public.cursos_historico','cid_priv.rp_eventos') then
     seq:=pg_get_serial_sequence(t,case when t='cid_priv.rp_eventos' then 'seq' else 'id' end)::regclass;
     execute format('select last_value::numeric+is_called::int from %s',seq) into proximo;
     proximos:=proximos||jsonb_build_object(t,proximo::text);
   end if;
 end loop;
 -- O texto preserva bigint e valores de JSONB sem conversão numérica em JavaScript.
 return jsonb_build_object('conteudo',jsonb_build_object('formato',3,'data',now(),
  'contagens',contagens,'tabelas',dados,'proximos',proximos)::text);
end $$;
create function public.cid_copia_guiada() returns jsonb language sql stable security invoker
 set search_path='' as $$select cid_priv.copia_guiada()$$;
revoke all on function cid_priv.copia_guiada(), public.cid_copia_guiada() from public,anon,authenticated;
grant execute on function cid_priv.copia_guiada(), public.cid_copia_guiada() to authenticated;
notify pgrst,'reload schema';
commit;
