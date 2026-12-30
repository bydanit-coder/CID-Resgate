-- R8.1 · Preparar a identificação. A correspondência validada é privada.
-- Entre 8a e 8b preencher só matricula nas fichas não administrativas, por UUID.
begin;
set local lock_timeout = '5s';
alter table public.profiles
  add column matricula integer unique check (matricula between 1000 and 9999);
commit;
