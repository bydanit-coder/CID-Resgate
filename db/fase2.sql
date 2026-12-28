-- Executar uma vez depois de db/fase1.sql. Não modifica dados existentes.
begin;
set local lock_timeout = '5s';

-- Só o histórico pode alterar as datas ativas. As funções de sincronização pertencem ao proprietário.
revoke insert,update on public.profiles from authenticated;
grant insert(id,numero_operacional,nome,email,role,turno_id,ativo,quartel,turno_origem,veio_cid),
      update(numero_operacional,nome,email,role,turno_id,ativo,so_teleferico,tele_posicao,quartel,turno_origem,veio_cid,gestor)
  on public.profiles to authenticated;

create function cid_priv.validar_curso() returns trigger
 language plpgsql security definer set search_path='' as $$
declare
  alvo uuid; curso text; ignorar bigint;
  anterior date; inicial_ru date; inicial_esp date;
  ficha public.profiles;
begin
  if tg_op='DELETE' then alvo:=old.user_id; curso:=old.tipo;
  else alvo:=new.user_id; curso:=new.tipo; end if;
  select * into ficha from public.profiles where id=alvo for update;
  if not found and tg_op='DELETE' then return old; end if;
  if tg_op<>'INSERT' then
    ignorar:=old.id;
    if exists (select from public.cursos_historico h where h.user_id=alvo and h.tipo=curso
      and (h.data,h.id)>(old.data,old.id)) then
      raise exception 'Só a data ativa pode ser alterada. Atualiza o histórico.';
    end if;
  end if;
  select max(h.data) filter (where h.tipo=curso),
         min(h.data) filter (where h.tipo='ru'),
         min(h.data) filter (where h.tipo in ('ra','rt'))
    into anterior,inicial_ru,inicial_esp
    from public.cursos_historico h where h.user_id=alvo and h.id is distinct from ignorar;
  inicial_esp:=least(inicial_esp,ficha.curso_ra,ficha.curso_rt);
  if tg_op='DELETE' then
    if curso='ru' and anterior is null and inicial_esp is not null then
      raise exception 'Mantém o RU inicial enquanto existir RA ou RT.';
    end if;
    return old;
  end if;
  if new.data is null or new.data>(now() at time zone 'Europe/Lisbon')::date then
    raise exception 'Data inválida ou futura.';
  end if;
  if anterior is not null then
    if new.data<=anterior then raise exception 'A renovação deve ser posterior à data anterior.'; end if;
  elsif curso='ru' then
    if new.data>inicial_esp then raise exception 'O RU inicial tem de preceder ou coincidir com o primeiro RA ou RT.'; end if;
  elsif inicial_ru is null or new.data<inicial_ru then
    raise exception 'Regista o RU inicial antes ou na data do primeiro RA ou RT.';
  end if;
  return new;
end $$;
revoke all on function cid_priv.validar_curso() from public,anon,authenticated;
create trigger cid_validar_curso before insert or update of data or delete on public.cursos_historico
 for each row execute function cid_priv.validar_curso();

-- A eliminação repõe apenas a data do curso escolhido. Preserva as outras datas da ficha.
create or replace function cid_priv.curso(p_uid uuid,p_tipo text,p_data date,p_nota text,p_del boolean)
 returns void language plpgsql security definer set search_path='' as $$
declare anterior date;
begin
 if not cid_priv.cordas() then raise exception 'Sem permissão.'; end if;
 if p_tipo is null or p_tipo not in ('ra','ru','rt') then raise exception 'Curso desconhecido.'; end if;
 perform 1 from public.profiles where id=p_uid for update;
 if not found then raise exception 'Ficha indisponível.'; end if;
 if p_del is not true then
   perform public.fn_add_curso(p_uid,p_tipo,p_data,p_nota);
   return;
 end if;
 delete from public.cursos_historico where id=(select id from public.cursos_historico
   where user_id=p_uid and tipo=p_tipo order by data desc,id desc limit 1);
 if not found then raise exception 'Curso sem histórico.'; end if;
 select max(data) into anterior from public.cursos_historico where user_id=p_uid and tipo=p_tipo;
 if p_tipo='ru' then update public.profiles set curso_ru=anterior where id=p_uid;
 elsif p_tipo='ra' then update public.profiles set curso_ra=anterior where id=p_uid;
 else update public.profiles set curso_rt=anterior where id=p_uid; end if;
end $$;
notify pgrst,'reload schema';
commit;
