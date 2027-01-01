import test from "node:test";
import assert from "node:assert/strict";
import { balanco, semNota } from "../balanco.js";
import { apresentarRelatorio, contexto } from "../relatorios.js";
import base from "./ficcao.json" with { type: "json" };
const ano = base.fonte;
const dez = { ...ano, anual: false, inicio: "2026-12-01" };
const ex = (patch = {}) => balanco({ ...dez, ...patch });
const vazio = { registos: [] };
const doc = { data: "2027-01-01", hoje: "2027-01-01", versao: 1 };
const html = (r) => apresentarRelatorio(r, doc, semNota());
const dif = (x, y) => assert.ok(Math.abs(x - y) < 1e-8);
test("12 cortes, 36 índices conferidos com cálculo independente", () => {
  const r = balanco(ano);
  assert.equal(r.meses.length, 12);
  r.meses.forEach(({ fecho: z }, i) =>
    [z.geral, z.rc, z.rt].forEach((m, j) => dif(m.valor, base.refs[i][j])),
  );
  assert.deepEqual(r.renovacoes, { prazo: 9, tarde: 2, pendente: 3, incerto: 0 });
  assert.equal(r.manobras.find((x) => x.m.id === 0).persistentes, 8);
});
test("Comparação estável, entrada, saída e indicação de registos tardios", () => {
  const r = ex();
  assert.equal(r.mesmos, 27);
  assert.ok(r.estavel > 1 && r.delta < -0.8);
  assert.equal(r.atual.geral.elegiveis, 28);
  assert.equal(r.retroativos, 1);
  const inicial = ex({ registos: dez.registos.filter((x) => x[4] <= dez.fim) });
  assert.equal(inicial.grupos[0].pessoas, 16);
  assert.equal(r.grupos[0].pessoas, 17);
  assert.equal(r.grupos[3].pessoas, inicial.grupos[3].pessoas);
});
test("Pessoas, dias e registos, incluindo posição, pontuais, externos e duplicado", () => {
  const r = ex({ registos: [...ano.registos, [7, 23, "2026-12-18", 1], [7, 23, "2027-01-01", 1]] });
  assert.deepEqual(r.grupos[3], { pessoas: 25, dias: 14, n: 99 });
  assert.deepEqual(
    r.grupos.map((x) => x.pessoas),
    [17, 12, 2, 25, 4],
  );
  assert.equal(r.integrantes, 24);
  assert.equal(r.rtPeriodo, 16);
  assert.equal(r.manobras.length, 23);
  assert.equal(r.manobras[0].alvos[0].n, 7);
  assert.deepEqual(r.grelha[1].pos[0].recentes, 1);
  assert.equal(r.outras[0].n, 8);
  assert.deepEqual(
    ex({ turno: 2 }).outras.map((z) => z.n),
    [0, 0, 0, 0],
  );
});
test("56 cursos, RA dispensa RU, sem data, sem equipa e sem autenticação", () => {
  const r = ex();
  assert.deepEqual(r.prazos, [4, 4, 3, 37, 3, 5]);
  assert.equal(r.formacao.length, 56);
  assert.ok(r.formacao.every((x) => x.t !== "ru" || !x.p.qualificacoes.includes("ra")));
  assert.ok(r.formacao.some((x) => x.p.role === "externo" && !x.p.equipa_rt && !x.p.auth_id));
  assert.ok(r.formacao.some((x) => x.p.role === "operacional" && !x.p.equipa_rt && !x.p.equipa_cordas));
});
test("Validade inclusiva, dias 0, 30, 31, 60, 61, 90 e 91", () => {
  for (const [d, classe] of [
    ["2022-12-30", 4],
    ["2022-12-31", 0],
    ["2023-01-30", 0],
    ["2023-01-31", 1],
    ["2023-03-01", 1],
    ["2023-03-02", 2],
    ["2023-03-31", 2],
    ["2023-04-01", 3],
  ]) {
    const eventos = structuredClone(ano.eventos);
    for (const z of eventos) if (z[1] === "profiles" && z[3].id === 4) z[3].curso_ra = d;
    assert.equal(
      ex({ eventos, cursos: ano.cursos.filter((x) => x[0] !== 4) }).formacao.find(
        (z) => z.p.id === 4 && z.t === "ra",
      ).classe,
      classe,
      d,
    );
  }
});
test("Uma transferência conta no turno do dia e uma vez na Companhia", () => {
  const registos = [
    [14, 0, "2026-12-15", null],
    [14, 0, "2026-12-16", null],
  ];
  const r = ex({ registos });
  assert.equal(r.grupos[3].pessoas, 1);
  assert.equal(r.turnos[1].atividade.pessoas, 1);
  assert.equal(r.turnos[2].atividade.pessoas, 1);
  assert.equal(ex({ turno: 2, registos }).grupos[3].n, 1);
  assert.equal(ex({ turno: 3, registos }).grupos[3].n, 1);
  assert.equal(r.fichas.find((z) => z.p.id === 14).p.turno_id, 3);
});
test("Sem histórico, sem elegíveis e sem prática documentada são situações distintas", () => {
  const old = ex({ desde: "2027-01-01" });
  assert.equal(old.atual.geral.valor, null);
  assert.equal(old.podeSuspender, false);
  assert.equal(old.porAtribuir, 106);
  assert.match(html(old), /Histórico insuficiente/);
  const nenhum = ex({ turno: 7 });
  assert.equal(nenhum.atual.geral.valor, null);
  assert.match(html(nenhum), /—/);
  const r = ex(vazio);
  assert.equal(r.atual.geral.valor, 0);
  assert.equal(r.manobras[0].sem, 24);
  assert.equal(r.manobras[0].antigas, 0);
  assert.doesNotMatch(html(r), /Compromissos operacionais/);
});
test("Suspensão confirmada só se compatível. Sem atividade corrente preserva o treino anterior", () => {
  const r = ex({ registos: [[1, 0, "2026-11-29", null]] });
  const n = { ...semNota(), estado: "suspenso", motivo: "operacional" };
  assert.ok(r.atual.rc.valor > 0);
  assert.ok(r.podeSuspender);
  assert.match(contexto(r, n), /Instrução suspensa/);
  assert.doesNotMatch(contexto(ex(), n), /Instrução suspensa/);
  assert.equal(ex({ registos: [[101, 23, "2026-12-12", 1]] }).podeSuspender, true);
  assert.equal(ex({ registos: [[29, 1, "2026-12-12", null]] }).podeSuspender, false);
});
test("Um retroativo posterior a uma suspensão exige revisão do mês", () => {
  const meses = [{ mes: "2026-08-01", nota: { ...semNota(), estado: "suspenso", motivo: "operacional" } }];
  const r = balanco({ ...ano, meses });
  assert.equal(r.meses[7].conflito, true);
  assert.match(contexto(r, semNota()), /rever/);
  const v = balanco({ ...ano, meses, registos: ano.registos.filter((x) => !x[2].startsWith("2026-08")) });
  assert.equal(v.meses[7].suspenso, true);
  assert.match(contexto(v, semNota()), /serviço operacional/i);
});
test("O anual em curso nunca preenche meses futuros ou duplica o mês incompleto", () => {
  const r = balanco({ ...ano, fim: "2026-04-07" });
  assert.equal(r.aberto, true);
  assert.equal(r.meses.length, 4);
  assert.equal(r.meses[3].completo, false);
  assert.equal(r.continuidade[0].completos, 3);
  assert.equal(r.manobras[0].persistentes, null);
});
test("Fevereiro bissexto e fronteira inclusiva de 90 dias", () => {
  const eventos = ano.eventos.filter((z) => z[0] === "2025-01-01").map((z) => ["2023-01-01", ...z.slice(1)]);
  const r = ex({
    inicio: "2024-02-01",
    fim: "2024-02-29",
    desde: "2023-01-01",
    eventos,
    registos: [
      [1, 23, "2023-12-02", 1],
      [2, 23, "2023-12-01", 1],
    ],
  });
  assert.equal(r.aberto, false);
  assert.equal(r.internas[0].recentes, 1);
});
test("Mudança de catálogo exclui da comparação só os afetados", () => {
  const eventos = [
    ...ano.eventos,
    ["2026-12-02", "manobras", "extra", { id: "extra", ativo: true, nome: "Nova" }],
  ];
  assert.equal(ex({ eventos }).mesmos, 4);
});
test("Prática em Teleférico não satisfaz a janela de Cordas", () => {
  const r = ex({ registos: [[1, 23, "2026-12-15", 3]] });
  assert.equal(r.turnos[0].comPratica, 0);
  assert.equal(r.internas[2].recentes, 1);
  assert.equal(r.grupos[0].pessoas, 0);
});
test("Notas e nomes não são interpretados como HTML", () => {
  const html = contexto(ex(), { ...semNota(), texto: "<img src=x onerror=alert()>" });
  assert.ok(!html.includes("<img"));
  const eventos = [
    ...ano.eventos,
    ["2026-12-02", "turnos", "1", { id: 1, nome: "<script>alert(1)</script>" }],
  ];
  assert.ok(!apresentarRelatorio(ex({ eventos }), doc, semNota()).includes("<script>"));
});

test("A reemissão considera uma data retroativa sem criar novas qualificações", () => {
  const fresh = ex({
    cursos: [...ano.cursos, [6, "ru", "2026-10-11"], [6, "ra", "2026-12-01"], [6, "ru", "2027-01-01"]],
  });
  assert.equal(fresh.formacao.find((x) => x.p.id === 6 && x.t === "ru").data, "2026-10-11");
  assert.ok(!fresh.formacao.find((x) => x.p.id === 6 && x.t === "ra"));
  assert.equal(ex().formacao.find((x) => x.p.id === 6 && x.t === "ru").classe, 5);
});

test("Histórico parcial agrega factos documentados sem projetar o turno atual", () => {
  const registos = [
    [14, 0, "2026-12-15", null, "2027-01-01"],
    [14, 23, "2026-12-15", 3],
    [14, 23, "2026-12-15", 3],
    [102, 23, "2026-12-18", 4],
  ];
  const old = ex({ desde: "2027-01-01", registos });
  assert.equal(old.arquivoParcial.n, 3);
  assert.equal(old.arquivoParcial.dias, 2);
  assert.equal(old.arquivoParcial.pessoas, 2);
  assert.equal(old.arquivoParcial.tardios, 1);
  assert.deepEqual(
    old.arquivoParcial.linhas.map((l) => l.n),
    [1, 0, 0, 1, 1],
  );
  assert.match(html(old), /todas as origens/);
  const rec = ex({ desde: "2027-01-01", registos, turno: 2 });
  assert.equal(rec.arquivoParcial, null);
  assert.doesNotMatch(html(rec), /todas as origens/);
  const r = balanco({ ...ano, desde: "2027-01-01", registos });
  assert.deepEqual(
    r.arquivoParcial.linhas.map((l) => l.n),
    [0, 0, 0, 3],
  );
  assert.doesNotMatch(html(r), /0 em 0/);
  assert.equal(r.atual.geral.valor, null);
});
