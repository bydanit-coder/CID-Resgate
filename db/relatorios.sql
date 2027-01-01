-- Instrução e prontidão. Aplicar depois de filtros-lote. Não reescreve as tabelas operacionais.
begin;
set local lock_timeout='5s';
lock table public.profiles,public.turnos,public.manobras in share row exclusive mode;
create table cid_priv.rp_origem(inicio date primary key);
insert into cid_priv.rp_origem values ((clock_timestamp() at time zone 'Europe/Lisbon')::date);
create table cid_priv.rp_eventos(
 seq bigint generated always as identity primary key,
 dia date not null, tabela text not null, chave text not null, valor jsonb,
 registado timestamptz not null default clock_timestamp()
);
create index rp_eventos_ficha on cid_priv.rp_eventos(tabela,chave,dia desc,seq desc);
create table cid_priv.rp_arquivo(
 inicio date not null, anual boolean not null, turno integer not null,
 versao integer not null, autor uuid not null, emitido timestamptz not null default clock_timestamp(),
 nota jsonb not null, fonte jsonb not null, primary key(inicio,anual,turno,versao)
);
revoke all on cid_priv.rp_arquivo,cid_priv.rp_eventos,cid_priv.rp_origem from public,anon,authenticated;
alter table cid_priv.rp_eventos enable row level security;
alter table cid_priv.rp_arquivo enable row level security;
alter table cid_priv.rp_origem enable row level security;

-- Projeção positiva. Sem e-mail, conta, nome pessoal, matrícula ou notas de cursos.
create function cid_priv.rp_campos(t text,j jsonb) returns jsonb language sql immutable
set search_path='' as $$
 select jsonb_object_agg(k,v) from jsonb_each(j) a(k,v)
 where k=any(case t when 'profiles' then array['id','ativo','role','turno_id','numero_operacional',
 'equipa_cordas','equipa_rt','cordas_definido','companhia','qualificacoes','acompanhamento',
 'curso_ra','curso_ru','curso_rt','processos']
 when 'manobras' then array['id','nome','especial','ativo'] else array['id','nome'] end)
$$;
create function cid_priv.rp_observar() returns trigger language plpgsql security definer set search_path='' as $$
declare j jsonb;
begin
 if tg_op<>'DELETE' then j:=cid_priv.rp_campos(tg_table_name,to_jsonb(new)); end if;
 if tg_op='UPDATE' and j is not distinct from cid_priv.rp_campos(tg_table_name,to_jsonb(old)) then return null; end if;
 insert into cid_priv.rp_eventos(dia,tabela,chave,valor) values
 ((clock_timestamp() at time zone 'Europe/Lisbon')::date,tg_table_name,coalesce(j->>'id',old.id::text),j);
 return null;
end $$;
revoke all on function cid_priv.rp_campos(text,jsonb),cid_priv.rp_observar() from public,anon,authenticated;
do $$declare t text;
begin
 foreach t in array array['profiles','turnos','manobras'] loop
  execute format('insert into cid_priv.rp_eventos(dia,tabela,chave,valor)
   select o.inicio,%L,x.id::text,cid_priv.rp_campos(%L,to_jsonb(x)) from public.%I x cross join cid_priv.rp_origem o',t,t,t);
  execute format('create trigger cid_rp after insert or update or delete on public.%I
    for each row execute function cid_priv.rp_observar()',t);
 end loop;
end$$;

-- Uma fotografia transacional dos factos disponíveis. Um evento por objeto e dia
-- civil no cálculo. O arquivo mantém também as práticas que venham a ser apagadas.
create function cid_priv.rp_fonte(i date,f date,a boolean,t integer) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
 'modelo',1,'desde',(select inicio from cid_priv.rp_origem),'fim',f,'inicio',i,'anual',a,'turno',t,
 'eventos',coalesce((select jsonb_agg(jsonb_build_array(dia,tabela,chave,valor) order by dia,seq)
 from (select distinct on (dia,tabela,chave) * from cid_priv.rp_eventos where dia<=f
 order by dia,tabela,chave,seq desc) e),'[]'),
 'registos',coalesce((select jsonb_agg(jsonb_build_array(user_id,manobra_id,realizado_em,posicao,
 (criado_em at time zone 'Europe/Lisbon')::date) order by id) from public.registos where realizado_em<=f),'[]'),
 'cursos',coalesce((select jsonb_agg(jsonb_build_array(user_id,tipo,data) order by id)
 from public.cursos_historico where data<=f),'[]'),
 'meses',case when a then coalesce((select jsonb_agg(jsonb_build_object('mes',inicio,'nota',nota,'versao',versao) order by inicio)
 from (select distinct on (inicio) inicio,nota,versao from cid_priv.rp_arquivo
 where not anual and turno=t and inicio between i and f order by inicio,versao desc) z),'[]') else '[]'::jsonb end)
$$;
revoke all on function cid_priv.rp_fonte(date,date,boolean,integer) from public,anon,authenticated;

-- -1 = última emissão (ou prévia), 0 = recalcular, N = emissão preservada.
-- Uma emissão recebe apenas o enquadramento e o identificador da prévia consultada.
create function cid_priv.rp(i date,a boolean,t integer,v integer,n jsonb,b text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 hj date:=(clock_timestamp() at time zone 'Europe/Lisbon')::date;
 fim date; serie integer; fonte jsonb; ficha cid_priv.rp_arquivo; chave text;
begin
 if cid_priv.cordas() is not true then raise exception 'Sem permissão.' using errcode='42501'; end if;
 if i is null or i<date '2000-01-01' or i>hj or extract(day from i)<>1 or a is null
  or (a and extract(month from i)<>1) or t is null or t<0 or v is null or v< -1
 then raise exception 'Período inválido.'; end if;
 fim:=(i+case when a then interval '12 months' else interval '1 month' end)::date-1;
 if n is not null then
  perform pg_advisory_xact_lock(529735,hashtext(i::text||a::text||t::text));
 end if;
 select coalesce(max(versao),0) into serie from cid_priv.rp_arquivo where inicio=i and anual=a and turno=t;
 if v=-1 then v:=serie; end if;
 if v>serie then raise exception 'Emissão inexistente.'; end if;
 if v=0 then
  if t<>0 and not exists(select from public.turnos where id=t) then raise exception 'Turno inválido.'; end if;
  fonte:=cid_priv.rp_fonte(i,least(fim,hj),a,t);
  chave:=encode(sha256(convert_to(fonte::text||'/'||serie::text,'UTF8')),'hex');
  if n is not null then
   if fim>=hj or b is distinct from chave then raise exception 'Rever a prévia antes de emitir.'; end if;
   if jsonb_typeof(n)<>'object' or not (n ?& array['estado','motivo','texto','revisao'])
    or n-array['estado','motivo','texto','revisao']<>'{}'::jsonb
    or exists(select from jsonb_each(n) where jsonb_typeof(value)<>'string')
    or n->>'estado' not in ('normal','condicionado','suspenso','sem_treino')
    or n->>'motivo' not in ('','operacional','formacao','outro')
    or (n->>'estado' in ('normal','sem_treino'))<>(n->>'motivo'='')
    or length(n->>'texto')>220 or length(n->>'revisao')>100 or (serie>0 and length(trim(n->>'revisao'))<3)
    or (n->>'motivo'='outro' and trim(n->>'texto')='')
   then raise exception 'Enquadramento inválido.'; end if;
   if n->>'estado' in ('suspenso','sem_treino') and (a or i<(fonte->>'desde')::date or exists(
    select from public.registos r left join lateral (select e.valor p from cid_priv.rp_eventos e
     where e.tabela='profiles' and e.chave=r.user_id::text and e.dia<=r.realizado_em
     order by e.dia desc,e.seq desc limit 1) x on true
    where r.realizado_em between i and fim and (x.p is null or
     (x.p->>'role'<>'externo' and (t=0 or (x.p->>'turno_id')::integer=t)))))
   then raise exception 'A suspensão integral é incompatível com o período.'; end if;
   serie:=serie+1;
   insert into cid_priv.rp_arquivo(inicio,anual,turno,versao,autor,nota,fonte)
    values(i,a,t,serie,(cid_priv.perfil()).id,n,fonte) returning * into ficha;
   v:=serie;
  elsif serie>0 then
   select nota into ficha.nota from cid_priv.rp_arquivo where inicio=i and anual=a and turno=t and versao=serie;
  end if;
 else
  if n is not null then raise exception 'Uma emissão é imutável.'; end if;
  select * into strict ficha from cid_priv.rp_arquivo where inicio=i and anual=a and turno=t and versao=v;
  fonte:=ficha.fonte;
 end if;
 return jsonb_build_object('fonte',fonte,'nota',ficha.nota,'base',chave,'versao',v,'total',serie,
 'data',coalesce((ficha.emitido at time zone 'Europe/Lisbon')::date,hj),'hoje',hj);
end $$;
create function public.cid_relatorio(p_inicio date,p_anual boolean,p_turno integer,p_versao integer default -1,
 p_nota jsonb default null,p_base text default null)
 returns jsonb language sql security invoker set search_path='' as $$
 select cid_priv.rp(p_inicio,p_anual,p_turno,p_versao,p_nota,p_base)
$$;
revoke all on function public.cid_relatorio(date,boolean,integer,integer,jsonb,text),
 cid_priv.rp(date,boolean,integer,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.cid_relatorio(date,boolean,integer,integer,jsonb,text),
 cid_priv.rp(date,boolean,integer,integer,jsonb,text) to authenticated;
commit;
