-- CID-Resgate. Confidencial. Executar integralmente no SQL Editor de um NOVO projeto Supabase.
begin;
set local lock_timeout='5s';
set local standard_conforming_strings=on;
set local search_path=public,pg_catalog;
do $$
begin
 if to_regnamespace('cid_priv') is not null or exists(select from pg_class where
  relnamespace='public'::regnamespace and relkind in ('r','p','v','m','S','f'))
  or exists(select from pg_proc where pronamespace='public'::regnamespace
    and not exists (select from pg_depend d where d.classid='pg_proc'::regclass and d.objid=pg_proc.oid and d.deptype='e'))
 then raise exception 'Destino ocupado. Pare e confirme o projeto. Não elimine tabelas.'; end if;
 if to_regclass('auth.users') is null then raise exception 'É necessário um projeto Supabase.'; end if;
end $$;
