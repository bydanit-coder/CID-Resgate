// Executar numa instância PostgreSQL descartável. Sem ligações ao Supabase.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { Client } = require("pg");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const db = new Client({
  host: "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  database: "cid_resgate_testes",
  user: process.env.PGUSER || "postgres",
  connectionTimeoutMillis: 5000,
});
const sql = (q) => db.query(q);
async function ensaiar() {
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
    const probe = await sql(
      "SELECT to_regnamespace('cid_priv') IS NULL AND to_regclass('public.profiles') IS NOT NULL AS anterior",
    );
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
    const fase8 = (parte) =>
      read("db/fase8" + parte + ".sql")
        .replace(/^begin;$/m, "")
        .replace(/commit;\s*$/, "");
    await sql(`SAVEPOINT identidade;
      select pg_temp.sessao(null);
      create temp table antes_treinos as table public.registos;
      create temp table antes_cursos as table public.cursos_historico;
      create temp table antes_audit as table public.auditoria;`);
    await sql(fase8("a"));
    await sql("update public.profiles set matricula=numero_operacional::integer where role<>'chefe_cordas'");
    await sql(fase8("b"));
    await sql("SAVEPOINT efetivo");
    await sql(
      read("db/fase10.sql")
        .replace(/^begin;$/m, "")
        .replace(/commit;\s*$/, ""),
    );
    for (const f of ["fase12-turnos", "fase13-prontidao", "filtros-lote", "relatorios"])
      await sql(
        read("db/" + f + ".sql")
          .replace(/^begin;$/m, "")
          .replace(/commit;\s*$/, ""),
      );
    const prev = "(date_trunc('month',current_date)-interval '1 month')::date";
    await sql(`select pg_temp.sessao(null);
      insert into public.registos(user_id,manobra_id,realizado_em,criado_por)
       values(pg_temp.pessoa(2),pg_temp.pessoa(101),${prev}+1,pg_temp.pessoa(2)) on conflict do nothing`);
    const rpc = "public.cid_relatorio(" + prev + ",false,0";
    await sql("set local role anon;select pg_temp.rejeitar($deny$select " + rpc + ")$deny$); reset role;");
    await sql("set local role authenticated;");
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, null]) {
      await sql(
        "select pg_temp.sessao(" +
          (n || "null") +
          ");select pg_temp.rejeitar($deny$select " +
          rpc +
          ")$deny$)",
      );
    }
    await sql(
      "select pg_temp.sessao(9);select pg_temp.rejeitar('select * from cid_priv.rp_arquivo'); select pg_temp.rejeitar('delete from cid_priv.rp_eventos')",
    );
    const get = async (v = -1, nota = null, b = null) =>
      (await db.query("select " + rpc + ",$1,$2,$3) r", [v, nota, b])).rows[0].r;
    const reject = async (fn) => {
      await sql("savepoint recusa");
      await assert.rejects(fn(), (e) => e.code === "P0001");
      await sql("rollback to recusa");
    };
    const primeira = await get();
    assert.equal(primeira.fonte.eventos.length, 0);
    const nota = { estado: "normal", motivo: "", texto: "", revisao: "" };
    await reject(() => get(0, { ...nota, estado: "suspenso", motivo: "operacional" }, primeira.base));
    await sql(
      "reset role; update cid_priv.rp_origem set inicio=" +
        prev +
        ";update cid_priv.rp_eventos set dia=" +
        prev +
        ";set local role authenticated",
    );
    const pre = await get(0);
    assert.ok(pre.fonte.eventos.length > 8);
    assert.doesNotMatch(JSON.stringify(pre.fonte), /auth_id|email|matricula|@/);
    await reject(() => get(0, nota, primeira.base));
    await reject(() => get(0, { ...nota, estado: "falso" }, pre.base));
    await reject(() => get(0, { ...nota, estado: "suspenso", motivo: "operacional" }, pre.base));
    const r = await get(0, { ...nota, estado: "condicionado", motivo: "operacional" }, pre.base);
    assert.equal(r.versao, 1);
    const { balanco } = await import("../balanco.js");
    assert.ok(balanco(r.fonte).grupos[3].n > 0);
    const atual = "date_trunc('month',current_date)::date";
    const aberto = (await sql("select public.cid_relatorio(" + atual + ",false,0,0) r")).rows[0].r;
    await reject(() =>
      db.query("select public.cid_relatorio(" + atual + ",false,0,0,$1,$2)", [nota, aberto.base]),
    );
    assert.equal((await sql("select public.cid_relatorio(" + prev + ",false,1) r")).rows[0].r.total, 0);
    await reject(() => get(0, nota, pre.base));
    await sql(
      "reset role; select pg_temp.sessao(null); delete from public.registos where realizado_em>=" +
        prev +
        "; update public.profiles set equipa_cordas=not equipa_cordas,cordas_definido=true where id=pg_temp.pessoa(2); select pg_temp.sessao(9); set local role authenticated",
    );
    const nova = await get(0);
    assert.notDeepEqual(nova.fonte.registos, r.fonte.registos);
    assert.deepEqual((await get()).fonte, r.fonte);
    assert.deepEqual(nova.fonte.eventos, r.fonte.eventos);
    await reject(() => get(0, nota, nova.base));
    const revised = await get(
      0,
      { ...nota, estado: "suspenso", motivo: "operacional", revisao: "Corrigido" },
      nova.base,
    );
    assert.equal(revised.versao, 2);
    assert.ok(balanco(revised.fonte).podeSuspender);
    assert.ok(!balanco((await get(1)).fonte).podeSuspender);
    const novaFonte = (await sql("select public.cid_relatorio(" + atual + ",false,0,0) r")).rows[0].r.fonte;
    assert.notDeepEqual(novaFonte.eventos, r.fonte.eventos);
    assert.deepEqual((await get(1)).fonte, r.fonte);
    const annual = (await sql("select public.cid_relatorio(date_trunc('year'," + prev + ")::date,true,0) r"))
      .rows[0].r;
    assert.equal(annual.fonte.meses[0].versao, 2);
    assert.equal(annual.fonte.meses[0].nota.motivo, "operacional");
    await sql("select pg_temp.sessao(2);select pg_temp.rejeitar($deny$select " + rpc + ",1)$deny$)");
    console.log("OK · Perfis, arquivo, acesso, prévia obsoleta, revisão, eliminação, suspensão e anual");
  } finally {
    await sql("ROLLBACK");
    await db.end();
  }
}
ensaiar().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
