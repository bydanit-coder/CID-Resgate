-- Integrado somente no assistente local. O esquema e os dados ficam na mesma transação.
-- O mapeamento é explícito. Um endereço só por si nunca dá acesso.
create temporary table cid_mapa(antiga uuid primary key,nova uuid unique not null) on commit drop;
insert into pg_temp.cid_mapa select * from jsonb_to_recordset(
 convert_from(decode('__MAPA__','base64'),'UTF8')::jsonb) a(antiga uuid,nova uuid);
do $recuperar$
declare
 copia jsonb:=convert_from(decode('__DADOS__','base64'),'UTF8')::jsonb;
 nomes text[]:=array['public.turnos','public.manobras','public.profiles',
 'public.operacional_manobra','public.teleferico_externos','public.cursos_historico',
 'public.registos','public.auditoria','cid_priv.vinculos','cid_priv.rp_origem',
 'cid_priv.rp_eventos','cid_priv.rp_arquivo'];
 t text; dados jsonb; n bigint; campo text; seguinte bigint; esperado bigint;
begin
 if copia->>'formato' is distinct from '3' then raise exception 'Formato inválido.'; end if;
 if exists(select from pg_temp.cid_mapa m
   left join jsonb_populate_recordset(null::public.profiles,copia->'tabelas'->'public.profiles') p on p.auth_id=m.antiga
   left join auth.users u on u.id=m.nova
   where p.id is null or u.id is null or u.deleted_at is not null or u.email_confirmed_at is null
     or p.email is null or lower(p.email) is distinct from lower(u.email))
 then raise exception 'Verifique o UID, o endereço e a confirmação de cada conta.'; end if;
 if exists(select from auth.users u where u.deleted_at is null and not exists(
  select from pg_temp.cid_mapa m where m.nova=u.id))
 then raise exception 'Há contas inesperadas no destino. Use um projeto novo e confira todos os UID.'; end if;
 foreach t in array nomes loop
  dados:=copia->'tabelas'->t;
  esperado:=(copia->'contagens'->>t)::bigint;
  if jsonb_typeof(dados) is distinct from 'array' or esperado is null or jsonb_array_length(dados)<>esperado
   then raise exception 'Cópia incompleta em %.',t; end if;
  execute format('select count(*) from %s',t::regclass) into n;
  if n<>0 then raise exception 'Destino ocupado em %.',t; end if;
  if t='public.profiles' then
    -- Preservar todas as chaves de ficha, incluindo a chefia e fichas sem autenticação.
    select jsonb_agg(case when x->>'auth_id' is null then x
      when m.nova is null then x||jsonb_build_object('auth_id',null,'email',null)
      else x||jsonb_build_object('auth_id',m.nova) end) into dados
    from jsonb_array_elements(dados) x left join pg_temp.cid_mapa m on m.antiga=(x->>'auth_id')::uuid;
  elsif t='cid_priv.vinculos' then
    -- Não dar permissões a contas desligadas ou omitidas.
    select coalesce(jsonb_agg(jsonb_build_object('conta',m.nova,'ficha',x->>'ficha')),'[]')
     into dados from jsonb_array_elements(dados) x join pg_temp.cid_mapa m on m.antiga=(x->>'conta')::uuid;
    esperado:=jsonb_array_length(dados);
  end if;
  execute format('alter table %s disable trigger user',t::regclass);
  execute format('insert into %1$s overriding system value select * from jsonb_populate_recordset(null::%1$s,$1)',t::regclass) using dados;
  execute format('alter table %s enable trigger user',t::regclass);
  execute format('select count(*) from %s',t::regclass) into n;
  if n<>esperado then raise exception 'Contagem incorreta em %.',t; end if;
  if t in ('public.turnos','public.registos','public.auditoria','public.cursos_historico','cid_priv.rp_eventos') then
   campo:=case when t='cid_priv.rp_eventos' then 'seq' else 'id' end;
   execute format('select coalesce(max(%I),0)+1 from %s',campo,t::regclass) into seguinte;
   seguinte:=greatest(seguinte,(copia->'proximos'->>t)::bigint);
   execute format('alter sequence %s restart with %s',pg_get_serial_sequence(t,campo)::regclass,seguinte);
  end if;
 end loop;
 if (select count(*) from public.profiles where role='chefe_cordas' and ativo)<>1
   or not exists(select from public.profiles where role='chefe_cordas' and ativo and auth_id is not null)
   or (select count(*) from cid_priv.rp_origem)<>1
   or exists(select from public.profiles p where p.matricula is not null and p.auth_id is not null
     and not exists(select from cid_priv.vinculos v where v.conta=p.auth_id and v.ficha=p.id))
 then raise exception 'Verifique a chefia, o histórico e as associações às fichas.'; end if;
end $recuperar$;
notify pgrst,'reload schema';
select 'CID recuperada' as estado, (select count(*) from public.profiles) fichas,
 (select count(*) from public.profiles where auth_id is not null) acessos,
 (select count(*) from public.registos) registos,(select count(*) from public.auditoria) auditoria,
 (select count(*) from cid_priv.rp_arquivo) relatorios;
commit;
