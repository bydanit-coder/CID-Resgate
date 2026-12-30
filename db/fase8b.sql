-- R8.2 · Só depois de conferir as matrículas. Preserva os UUID e as referências existentes.
begin;
set local lock_timeout = '5s';
lock table public.profiles in access exclusive mode;
alter table public.profiles
  add constraint cid_identidade check ((role='chefe_cordas') = (matricula is null)),
  add column auth_id uuid unique references auth.users(id) on delete set null,
  alter column id set default gen_random_uuid(),
  drop constraint profiles_id_fkey;
update public.profiles set auth_id=id;
create unique index cid_numero_ativo on public.profiles ((numero_operacional::integer))
  where ativo and numero_operacional is not null;
alter table public.cursos_historico
  drop constraint cursos_historico_criado_por_fkey,
  add constraint cursos_historico_criado_por_fkey foreign key (criado_por) references public.profiles(id);

-- Uma conta antiga nunca serve de atalho para uma segunda ficha.
create table cid_priv.vinculos(
  conta uuid primary key references auth.users on delete cascade,
  ficha uuid not null references public.profiles(id) on delete cascade
);
revoke all on cid_priv.vinculos from public, anon, authenticated;
insert into cid_priv.vinculos select auth_id,id from public.profiles where matricula is not null;

revoke insert,update on public.profiles from authenticated;
grant insert(matricula,numero_operacional,nome,role,turno_id,ativo,quartel,turno_origem,veio_cid),
      update(numero_operacional,nome,role,turno_id,ativo,so_teleferico,tele_posicao,quartel,turno_origem,veio_cid,gestor)
  on public.profiles to authenticated;

create or replace function cid_priv.perfil() returns public.profiles
 language sql stable security definer set search_path='' as $$
 select p from public.profiles p join auth.users u on u.id=p.auth_id
 where p.auth_id=auth.uid() and p.ativo and u.deleted_at is null and u.email_confirmed_at is not null
 and lower(u.email)=lower(p.email)
 and (p.role='chefe_cordas' or (p.role in ('chefe_turno','operacional') and p.turno_id is not null))
$$;

create function cid_priv.meu_id() returns uuid language sql stable security definer set search_path='' as $$
 select (cid_priv.perfil()).id
$$;
revoke all on function cid_priv.meu_id() from public,anon;
grant execute on function cid_priv.meu_id() to authenticated;
alter table public.registos alter column criado_por set default cid_priv.meu_id();
alter policy cid_perfil on public.profiles
 using ((select cid_priv.cordas()) or id=(select cid_priv.meu_id()));
alter policy cid_hist on public.cursos_historico
 using ((select cid_priv.cordas()) or user_id=(select cid_priv.meu_id()));
alter policy cid_inserir on public.registos
 with check (cid_priv.alvo(user_id,false) and criado_por=(select cid_priv.meu_id())
 and exists(select from public.manobras m where m.id=registos.manobra_id and m.ativo));

-- A matrícula só é atribuída uma vez. A eliminação da conta limpa o contacto de acesso.
create function cid_priv.identidade() returns trigger language plpgsql set search_path='' as $$
begin
 if new.id is distinct from old.id or new.matricula is distinct from old.matricula then
   raise exception 'A identidade da ficha é permanente.';
 end if;
 if new.auth_id is distinct from old.auth_id then
   if old.email is not null and old.matricula is not null and nullif(btrim(old.nome),'') is null then
     new.nome := initcap(replace(replace(split_part(old.email,'@',1),'.',' '),'-',' '));
   end if;
   if new.auth_id is null then new.email:=null; end if;
 end if;
 return new;
end $$;
revoke all on function cid_priv.identidade() from public,anon,authenticated;
create trigger cid_identidade before update on public.profiles for each row execute function cid_priv.identidade();

CREATE OR REPLACE FUNCTION public.fn_auditar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_old jsonb; v_new jsonb; v_id text; v_uid uuid;
  v_num text; v_claims text; v_mname text; v_pname text;
begin
  begin v_uid := auth.uid(); exception when others then v_uid := null; end;
  if v_uid is null then
    begin
      v_claims := current_setting('request.jwt.claims', true);
      if v_claims is not null and v_claims <> '' then
        v_uid := (v_claims::jsonb ->> 'sub')::uuid;
      end if;
    exception when others then null; end;
  end if;

  if v_uid is not null then
    select p.id, coalesce(p.numero_operacional, p.nome, replace(split_part(p.email,'@',1),'.',' '))
      into v_uid, v_num from public.profiles p where p.auth_id = v_uid;
  end if;

  if tg_op = 'INSERT' then
    v_old := null; v_new := to_jsonb(new); v_id := coalesce(new.id::text,'');
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old); v_new := to_jsonb(new); v_id := coalesce(new.id::text, old.id::text,'');
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old); v_new := null; v_id := coalesce(old.id::text,'');
  end if;

  if tg_table_name = 'registos' then
    select m.nome into v_mname from public.manobras m
     where m.id = case when tg_op = 'DELETE' then (v_old->>'manobra_id')::uuid
                       else (v_new->>'manobra_id')::uuid end;
    select coalesce(p.numero_operacional, p.nome, replace(split_part(p.email,'@',1),'.',' '))
      into v_pname from public.profiles p
     where p.id = case when tg_op = 'DELETE' then (v_old->>'user_id')::uuid
                       else (v_new->>'user_id')::uuid end;
    if v_old is not null then
      v_old := v_old || jsonb_build_object('_manobra', coalesce(v_mname,'—'), '_pessoa', coalesce(v_pname,'—'));
    end if;
    if v_new is not null then
      v_new := v_new || jsonb_build_object('_manobra', coalesce(v_mname,'—'), '_pessoa', coalesce(v_pname,'—'));
    end if;
  end if;

  insert into public.auditoria (tabela, operacao, registo_id, dados_antigos, dados_novos, user_id, user_numero)
  values (tg_table_name, tg_op, v_id, v_old, v_new, v_uid, v_num);

  return case tg_op when 'DELETE' then old else new end;
end; $function$;

CREATE OR REPLACE FUNCTION cid_priv.auditar_atribuicao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare antes jsonb; depois jsonb; chave jsonb;
begin
 if tg_op<>'INSERT' then antes:=to_jsonb(old); end if;
 if tg_op<>'DELETE' then depois:=to_jsonb(new); end if;
 chave:=coalesce(depois,antes);
 insert into public.auditoria(tabela,operacao,registo_id,dados_antigos,dados_novos,user_id,user_numero)
 values(tg_table_name,tg_op,(chave->>'user_id')||'/'||(chave->>'manobra_id'),antes,depois,cid_priv.meu_id(),
   (select coalesce(p.numero_operacional,p.nome) from public.profiles p where p.id=cid_priv.meu_id()));
 return null;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_guard_profiles()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_role text; v_turno integer; v_gestor boolean;
begin
  if auth.uid() is null then return new; end if;
  select role, turno_id, gestor into v_role, v_turno, v_gestor from public.profiles where auth_id = auth.uid() and ativo;
  if v_role = 'chefe_cordas' then return new; end if;
  if v_role = 'chefe_turno' or coalesce(v_gestor, false) then
    if old.turno_id is distinct from v_turno then raise exception 'Sem permissão sobre este turno.'; end if;
    if old.ativo = false and new.ativo = true then raise exception 'Só o Chefe das Cordas pode reativar um perfil.'; end if;
    if (new.role is distinct from old.role) or (new.numero_operacional is distinct from old.numero_operacional)
       or (new.turno_id is distinct from old.turno_id) or (new.curso_ra is distinct from old.curso_ra)
       or (new.curso_ru is distinct from old.curso_ru) or (new.curso_rt is distinct from old.curso_rt)
       or (new.quartel is distinct from old.quartel) or (new.email is distinct from old.email) then
      raise exception 'Sem permissão para alterar estes campos.';
    end if;
    return new;
  end if;
  raise exception 'Sem permissão.';
end; $function$;

CREATE OR REPLACE FUNCTION public.is_cordas()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles where auth_id = auth.uid() and ativo and role = 'chefe_cordas' and ativo <> false);
$function$;

CREATE OR REPLACE FUNCTION public.is_chefe_turno()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles where auth_id = auth.uid() and ativo and role = 'chefe_turno' and ativo <> false);
$function$;

CREATE OR REPLACE FUNCTION public.is_gestor()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles where auth_id = auth.uid() and ativo and gestor = true and ativo <> false);
$function$;

CREATE OR REPLACE FUNCTION public.my_turno_id()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select turno_id from public.profiles where auth_id = auth.uid() and ativo;
$function$;

CREATE OR REPLACE FUNCTION public.fn_add_curso(p_uid uuid, p_tipo text, p_data date, p_nota text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_cordas() then raise exception 'Apenas o Chefe das Cordas pode gerir cursos.'; end if;
  insert into public.cursos_historico (user_id, tipo, data, criado_por, nota)
  values (p_uid, p_tipo, p_data, cid_priv.meu_id(), p_nota);
end; $function$;

CREATE OR REPLACE FUNCTION public.transferir_gestao_v2(p_email text, p_nome text, p_novo_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_alvo public.profiles%rowtype;
begin
  if not exists (select 1 from public.profiles where auth_id = auth.uid() and ativo and role = 'chefe_cordas' and ativo = true) then
    raise exception 'Sem permissão.';
  end if;
  if p_novo_id is not null then
    insert into public.profiles (id, auth_id, nome, email, role, ativo, numero_operacional, turno_id)
    values (p_novo_id, p_novo_id, p_nome, p_email, 'chefe_cordas', true, null, null)
    on conflict (id) do update set auth_id = excluded.auth_id, nome = excluded.nome, email = excluded.email, role = 'chefe_cordas',
      ativo = true, numero_operacional = null, turno_id = null;
  else
    select * into v_alvo from public.profiles where lower(email) = lower(p_email);
    if not found then raise exception 'Esse e-mail ainda não tem conta.'; end if;
    if v_alvo.numero_operacional is not null then raise exception 'Só podes transferir para quem não tem número operacional.'; end if;
    update public.profiles set role = 'chefe_cordas', ativo = true, numero_operacional = null, turno_id = null, nome = p_nome
    where id = v_alvo.id;
  end if;
  update public.profiles set ativo = false where auth_id = auth.uid() and ativo;
end; $function$;

CREATE OR REPLACE FUNCTION cid_priv.convite(p_acao text, p_email text, p_nome text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   if alvo=uid or exists(select from cid_priv.vinculos where conta=alvo) or exists(select from public.profiles where (id=alvo or auth_id=alvo) and (ativo or matricula is not null))
    then raise exception 'Escolha uma conta sem perfil operacional ou chefia ativa.'; end if;
   delete from cid_priv.convites where criado<=now()-interval '24 hours';
   insert into cid_priv.convites(titular,destino,email,nome) values(uid,alvo,e,btrim(p_nome));
   return '{}'::jsonb;
 end if;
 if p_acao='concluir' then
   select * into pedido from cid_priv.convites where titular=uid and aceite and criado>now()-interval '24 hours' and email=e for update;
   if not found then raise exception 'Aguarde a aceitação do sucessor.'; end if;
   perform 1 from auth.users where id=pedido.destino and lower(email)=e and email_confirmed_at is not null and deleted_at is null for update;
   if not found or exists(select from cid_priv.vinculos where conta=pedido.destino) or exists(select from public.profiles where (id=pedido.destino or auth_id=pedido.destino) and (ativo or matricula is not null) for update)
     then raise exception 'A conta de destino mudou.'; end if;
   perform public.transferir_gestao_v2(pedido.email,pedido.nome,pedido.destino);
   if not exists(select from public.profiles where id=pedido.destino and ativo and role='chefe_cordas')
      or exists(select from public.profiles where id=uid and ativo) then raise exception 'Transferência incompleta.'; end if;
   delete from cid_priv.convites where titular=uid;
   return '{}'::jsonb;
 end if;
 raise exception 'Operação inválida.';
end $function$;

-- A chefia escolhe a ficha explicitamente. O servidor resolve a conta e rejeita alterações concorrentes.
create function cid_priv.acesso(p_ficha uuid,p_anterior uuid,p_email text) returns void
 language plpgsql security definer set search_path='' as $$
declare p public.profiles; conta_id uuid; e text:=lower(btrim(p_email));
begin
 if cid_priv.cordas() is not true then raise exception 'Sem permissão.'; end if;
 select * into p from public.profiles where id=p_ficha and matricula is not null for update;
 if not found or p.auth_id is distinct from p_anterior then
   raise exception 'A ficha ou o acesso mudou. Atualiza antes de continuar.';
 end if;
 if e is not null then
   if not p.ativo or p.role not in ('operacional','chefe_turno') or p.turno_id is null
      or e !~ '^[a-z0-9]+([.-][a-z0-9]+)*@cm-lisboa[.]pt$' then
     raise exception 'Ficha ou e-mail inválido para acesso.';
   end if;
   select id into strict conta_id from auth.users where lower(email)=e and deleted_at is null for update;
   if exists(select from public.profiles where (id=conta_id or auth_id=conta_id) and id<>p.id)
      or exists(select from cid_priv.convites where destino=conta_id and criado>now()-interval '24 hours')
      or exists(select from cid_priv.vinculos where conta=conta_id and ficha<>p.id)
   then raise exception 'Conta reservada ou associada a outra ficha.'; end if;
   insert into cid_priv.vinculos(conta,ficha) values(conta_id,p.id) on conflict (conta) do nothing;
 end if;
 update public.profiles set auth_id=conta_id,email=e where id=p.id;
exception when no_data_found or too_many_rows then
 raise exception 'Não foi possível identificar uma conta única para este e-mail.';
end $$;
create function public.cid_acesso(p_ficha uuid,p_anterior uuid,p_email text) returns void
 language sql security invoker set search_path='' as $$
 select cid_priv.acesso(p_ficha,p_anterior,p_email)
$$;
revoke all on function cid_priv.acesso(uuid,uuid,text),public.cid_acesso(uuid,uuid,text) from public,anon;
grant execute on function cid_priv.acesso(uuid,uuid,text),public.cid_acesso(uuid,uuid,text) to authenticated;
commit;
