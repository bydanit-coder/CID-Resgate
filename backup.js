// Apenas dados da aplicação. As identidades Supabase Auth são um pré-requisito do restauro.
const tables = ["turnos","manobras","profiles","operacional_manobra","teleferico_externos",
  "cursos_historico","registos","auditoria"];
const sequenced = new Set(["turnos","registos","cursos_historico","auditoria"]);

export function verificarCopia(bk) {
  if (bk?.meta?.versao !== 2 || !bk.meta.gerado_em) throw new Error("Formato da cópia inválido.");
  for (const t of tables) {
    const rows = bk[t];
    if (!Array.isArray(rows) || rows.length !== bk.meta.contagens?.[t])
      throw new Error("Cópia incompleta em " + t + ".");
    const ids = new Set();
    for (const row of rows) {
      const key = t === "operacional_manobra" ? row.user_id + "/" + row.manobra_id : row.id;
      if (key == null || ids.has(key) || (typeof key === "number" && !Number.isSafeInteger(key)))
        throw new Error("Identificador inválido em " + t + ".");
      ids.add(key);
    }
  }
  if (!bk.profiles.some(p => p.ativo && p.role === "chefe_cordas"))
    throw new Error("Cópia sem chefia ativa.");
  return bk;
}

// Um só ficheiro e uma só transação. Não apaga dados nem desliga chaves estrangeiras.
export function sqlRestauro(bk) {
  verificarCopia(bk);
  const a = [
    "-- CID-Resgate | executar apenas em ambiente isolado com o mesmo esquema e identidades Auth repostas.",
    "-- Confirmar o acesso do titular antes de promover a base recuperada.",
    "BEGIN;", "SET LOCAL standard_conforming_strings = on;", "SET LOCAL lock_timeout = '5s';",
    "LOCK TABLE " + tables.map(t => "public." + t).join(", ") + " IN ACCESS EXCLUSIVE MODE;"
  ];
  for (const t of tables) {
    a.push("DO $$ BEGIN IF EXISTS (SELECT FROM public." + t +
      ") THEN RAISE EXCEPTION 'A tabela " + t + " não está vazia.'; END IF; END $$;");
    a.push("ALTER TABLE public." + t + " DISABLE TRIGGER USER;");
  }
  for (const t of tables) {
    for (let i=0; i<bk[t].length; i+=100) {
      const raw = JSON.stringify(bk[t].slice(i,i+100)).replaceAll("'", "''");
      a.push("INSERT INTO public." + t + " OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::public." + t + ", '" + raw + "'::jsonb);");
    }
    a.push("DO $$ BEGIN IF (SELECT count(*) FROM public." + t + ") <> " + bk[t].length +
      " THEN RAISE EXCEPTION 'Contagem incorreta em " + t + ".'; END IF; END $$;");
    a.push("ALTER TABLE public." + t + " ENABLE TRIGGER USER;");
  }
  // RESTART é transacional e permite reverter também os contadores.
  for (const t of sequenced) a.push("DO $$ BEGIN EXECUTE format('ALTER SEQUENCE %s RESTART WITH %s', " +
    "pg_get_serial_sequence('public." + t + "','id'), (SELECT coalesce(max(id),0)+1 FROM public." + t + ")); END $$;");
  a.push("COMMIT;");
  return a.join("\n");
}
