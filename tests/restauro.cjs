// Executar numa instância PostgreSQL descartável. Sem ligações ao Supabase.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { Client } = require("pg");
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const db = new Client({
  host: "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  database: "cid_resgate_testes",
  user: process.env.PGUSER || "postgres",
  connectionTimeoutMillis: 5000
});
const sql = q => db.query(q);
const snapshot = async () => {
  const results = await sql("SET LOCAL ROLE authenticated; SELECT public.cid_backup() AS bk; RESET ROLE;");
  return results[1].rows[0].bk;
};
const sorted = bk => Object.fromEntries(Object.keys(bk.meta.contagens).map(
  key => [key, bk[key].map(row => JSON.stringify(row)).sort()]
));

async function ensaiar() {
  const { sqlRestauro, verificarCopia } = await import("../backup.js");
  const [base, seed] = read("Migrations/migração completa").split("-- ===== 14. SEED");
  assert.ok(base && seed, "Separador dos dados iniciais em falta.");
  const patch = read("db/fase1.sql");
  assert.match(patch, /^begin;$/m);
  assert.match(patch, /commit;\s*$/);
  await db.connect();
  try {
    await sql("BEGIN");
    const { rows } = await sql(`
      SELECT current_database() = 'cid_resgate_testes'
       AND to_regnamespace('auth') IS NULL
       AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname IN ('authenticated','anon'))
       AND NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public') AS livre`);
    assert.equal(rows[0].livre, true, "Exige PostgreSQL local descartável com base vazia.");
    await sql(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,
        last_sign_in_at timestamptz,deleted_at timestamptz);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_user::text$$;
      GRANT USAGE ON SCHEMA auth TO anon,authenticated;`);
    await sql(base);
    const migration = patch.replace(/^begin;$/m, "").replace(/commit;\s*$/, "");
    await sql("SAVEPOINT migracao");
    await sql(migration);
    await sql("ROLLBACK TO migracao");
    const probe = await sql("SELECT to_regnamespace('cid_priv') IS NULL AND to_regclass('public.profiles') IS NOT NULL AS anterior");
    assert.equal(probe.rows[0].anterior, true, "Reversão da migração");
    await sql(migration);
    const fase2 = read("db/fase2.sql");
    assert.match(fase2, /^begin;$/m);
    assert.match(fase2, /commit;\s*$/);
    const cursos = fase2.replace(/^begin;$/m, "").replace(/commit;\s*$/, "");
    await sql("SAVEPOINT fase2");
    await sql(cursos);
    await sql("ROLLBACK TO fase2");
    await sql(cursos);
    await sql(read("tests/permissoes.sql"));
    console.log("Permissões e sucessão OK");
    await sql(read("tests/cursos.sql"));
    const fase8 = parte => read("db/fase8"+parte+".sql").replace(/^begin;$/m, "").replace(/commit;\s*$/, "");
    await sql(`SAVEPOINT identidade;
      select pg_temp.sessao(null);
      create temp table antes_treinos as table public.registos;
      create temp table antes_cursos as table public.cursos_historico;
      create temp table antes_audit as table public.auditoria;`);
    await sql(fase8("a"));
    await sql("update public.profiles set matricula=numero_operacional::integer where role<>'chefe_cordas'");
    await sql(fase8("b"));
    await sql("SAVEPOINT efetivo");
    await sql(read("db/fase10.sql").replace(/^begin;$/m, "").replace(/commit;\s*$/, ""));
    await sql(read("tests/efetivo.sql"));
    await sql("ROLLBACK TO efetivo");
    console.log("Equipas, qualificações e revalidações OK");
    await sql(read("tests/identidade.sql"));
    await sql("ROLLBACK TO identidade");
    console.log("Identidade, histórico, sucessão e acessos OK");
    console.log("Cursos e revalidações OK");
    await sql(`
      INSERT INTO public.operacional_manobra(user_id,manobra_id,atribuido_por)
        VALUES(pg_temp.pessoa(2),pg_temp.pessoa(101),pg_temp.pessoa(9));
      INSERT INTO public.teleferico_externos(numero_operacional,nome) VALUES('9988','Exemplo d''alfa');
      SELECT pg_temp.sessao(9);`);
    for (const n of [999, 1000, 1001, 2001]) {
      await sql(`
        SAVEPOINT volume;
        ALTER TABLE public.registos DISABLE TRIGGER USER;
        ALTER TABLE public.cursos_historico DISABLE TRIGGER USER;
        TRUNCATE public.registos, public.auditoria, public.cursos_historico;
        INSERT INTO public.registos(user_id,manobra_id,realizado_em,criado_por)
          SELECT pg_temp.pessoa(2),pg_temp.pessoa(101),current_date-i,pg_temp.pessoa(2) FROM generate_series(1,${n}) i;
        INSERT INTO public.cursos_historico(user_id,tipo,data)
          SELECT pg_temp.pessoa(2),'ru',current_date-i FROM generate_series(1,${n}) i;
        INSERT INTO public.auditoria(tabela,operacao,dados_novos)
          SELECT 'profiles','INSERT',jsonb_build_object('ordem',i) FROM generate_series(1,${n}) i;
        ALTER TABLE public.registos ENABLE TRIGGER USER;
        ALTER TABLE public.cursos_historico ENABLE TRIGGER USER;`);
      const bk = await snapshot();
      for (const t of ["cursos_historico", "auditoria", "registos"]) assert.equal(bk[t].length, n);
      const broken = structuredClone(bk);
      broken.auditoria.pop();
      assert.throws(() => verificarCopia(broken), /incompleta/);
      const restore = sqlRestauro(bk);
      assert.match(restore, /^BEGIN;$/m);
      assert.match(restore, /COMMIT;$/);
      const script = restore.replace(/^BEGIN;$/m, "").replace(/COMMIT;$/, "");
      await sql("SAVEPOINT ocupado");
      await assert.rejects(sql(script), /vazia/);
      await sql("ROLLBACK TO ocupado");
      assert.deepEqual(sorted(await snapshot()), sorted(bk));
      await sql(`TRUNCATE public.registos,public.cursos_historico,public.auditoria,public.manobras,
        public.profiles,public.operacional_manobra,public.turnos,public.teleferico_externos`);
      if (n === 999) {
        await sql("SAVEPOINT falta_conta");
        await sql("DELETE FROM auth.users WHERE id=pg_temp.pessoa(6)");
        await assert.rejects(sql(script), e => e.code === "23503");
        await sql("ROLLBACK TO falta_conta");
      }
      await sql(script);
      assert.deepEqual(sorted(await snapshot()), sorted(bk));
      await sql(`SET LOCAL ROLE authenticated;
        SELECT pg_temp.sessao(2);
        SELECT pg_temp.verificar(cid_priv.ativo(),'chefe de turno');
        SELECT pg_temp.sessao(6);
        SELECT pg_temp.verificar(cid_priv.ativo(),'operacional');
        RESET ROLE;`);
      console.log(n, "OK, oito tabelas idênticas, cópia truncada recusada, destino ocupado protegido");
      await sql("ROLLBACK TO volume");
    }
  } finally {
    try { await sql("ROLLBACK"); } finally { await db.end(); }
  }
}
ensaiar().catch(e => { console.error(e.message); process.exitCode = 1; });
