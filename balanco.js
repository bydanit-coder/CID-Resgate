// Projeção de uma emissão. Não depende da sessão nem da data do dispositivo.
import { civil, iso, somarMeses, mesesCompletos } from "./datas.js";
import { isSpecialMove } from "./utils.js";
import {
  prontidao,
  criarEstado,
  acumular,
  media,
  resultado,
  teleferico,
  emCordas,
  emRT,
  membroCID,
  interno,
  aplicavel,
} from "./prontidao.js";
import { planoCursos, segue, origem, ordemNumero } from "./efetivo.js";

const distintos = (a) => new Set(a).size;
const menos = (data, n) => iso(...data.slice(0, 7).split("-").map(Number), Number(data.slice(8)) - n);
const contar = (a) => ({
  pessoas: distintos(a.map((x) => x.id)),
  dias: distintos(a.map((x) => x.dia)),
  n: a.length,
});
const igual = (a, b) => String(a) === String(b);
const lista = (m) => [...m.values()];
const grupo = (p, t) => membroCID(p) && (!t || igual(p.turno_id, t));
const externo = (p) => p?.ativo && p.role === "externo";
const recente = (item, d) => !!item.data && item.data >= menos(d, 89);
const antiga = (item, d) => !!item.data && mesesCompletos(item.data, d) >= 6;
export const motivos = {
  operacional: "Compromissos operacionais",
  formacao: "Outras ações de formação",
  outro: "Outro motivo comunicado",
};
export const semNota = () => ({ estado: "normal", motivo: "", texto: "", revisao: "" });
export const integral = (nota) => ["sem_treino", "suspenso"].includes(nota?.estado);

function linhaTemporal(f) {
  const tabelas = { profiles: new Map(), manobras: new Map(), turnos: new Map() };
  const dias = new Set();
  for (const [dia, tabela, k, v] of f.eventos) {
    if (dia > f.fim || dia < f.desde) continue;
    const m = tabelas[tabela],
      id = String(k);
    if (!m.has(id)) m.set(id, []);
    m.get(id).push({ dia, v });
    dias.add(dia);
  }
  function obter(t, id, d) {
    const a = tabelas[t].get(String(id));
    if (!a || d < f.desde) return null;
    let l = 0,
      r = a.length;
    while (l < r) {
      const i = (l + r) >>> 1;
      if (a[i].dia <= d) l = i + 1;
      else r = i;
    }
    return a[l - 1]?.v ?? null;
  }
  const todos = (t, d) => [...tabelas[t].keys()].map((id) => obter(t, id, d)).filter(Boolean);
  const datas = (i, fim) => [i, ...[...dias].filter((x) => x > i && x <= fim).sort()];
  return { todos, obter, datas };
}

// Renovação associada à data limite do curso anterior, inclusive. Uma pessoa que
// deixou de ser acompanhada ou tem RA na data relevante não gera um RU em atraso.
function prazosAnuais(f, h) {
  const series = new Map(),
    saldo = { prazo: 0, tarde: 0, pendente: 0, incerto: 0 };
  for (const [id, t, d] of f.cursos) {
    if (!civil(d) || d > f.fim) continue;
    const k = id + ":" + t;
    if (!series.has(k)) series.set(k, { id, t, datas: new Set() });
    series.get(k).datas.add(d);
  }
  for (const { id, t, datas } of series.values()) {
    const ds = [...datas].sort();
    ds.forEach((d, i) => {
      const vence = somarMeses(d, 48),
        nova = ds[i + 1];
      if (vence < f.inicio || vence > f.fim) return;
      const ref = nova && nova < vence ? nova : vence;
      const p = h.obter("profiles", id, ref);
      if (!p) {
        saldo.incerto++;
        return;
      }
      if (!p.ativo || p.role === "chefe_cordas" || (f.turno && !grupo(p, f.turno)) || !segue(p, t)) return;
      if (!nova) {
        const atual = h.obter("profiles", id, f.fim);
        if (!atual?.ativo || !segue(atual, t) || (f.turno && !grupo(atual, f.turno))) return;
      }
      saldo[!nova ? "pendente" : nova <= vence ? "prazo" : "tarde"]++;
    });
  }
  return saldo;
}

export function balanco(f) {
  if (f.modelo !== 1 || !civil(f.inicio) || !civil(f.fim) || !civil(f.desde) || f.fim < f.inicio)
    throw Error("Fonte inválida.");
  const { inicio, fim, anual, turno, desde } = f,
    h = linhaTemporal(f);
  const meses = [];
  for (let i = inicio; i <= fim; i = somarMeses(i, 1)) {
    const ultimo = menos(somarMeses(i, 1), 1);
    meses.push({
      inicio: i,
      fim: ultimo > fim ? fim : ultimo,
      completo: ultimo <= fim,
      nota: f.meses.find((x) => x.mes === i)?.nota,
    });
  }
  const estado = criarEstado(),
    ativ = [],
    porAtribuir = [],
    semComposicao = [],
    chaves = new Set();
  const treinos = f.registos
    .filter((x) => civil(x[2]) && x[2] <= fim)
    .sort((a, b) => a[2].localeCompare(b[2]));
  let indice = 0;
  function ate(corte) {
    while (indice < treinos.length && treinos[indice][2] <= corte) {
      const [id, m, dia, pos, entrada] = treinos[indice++];
      const k = JSON.stringify([id, m, dia, pos]);
      if (chaves.has(k)) continue;
      chaves.add(k);
      const v = h.obter("manobras", m, dia);
      const rt = v ? isSpecialMove(v) : pos != null;
      if ((rt && ![1, 2, 3, 4].includes(pos)) || (!rt && pos != null)) {
        if (dia >= inicio) porAtribuir.push(dia);
        continue;
      }
      acumular(estado, { user_id: id, manobra_id: m, realizado_em: dia, posicao: pos }, corte);
      if (dia < inicio) continue;
      if (fim < desde && !turno) semComposicao.push({ id, dia, pos, entrada });
      const p = h.obter("profiles", id, dia);
      if (!p || !v || (!externo(p) && !membroCID(p))) {
        porAtribuir.push(dia);
        continue;
      }
      if (!(grupo(p, turno) || (!turno && externo(p) && rt))) continue;
      ativ.push({
        id,
        dia,
        m,
        rt,
        pos,
        entrada,
        ext: externo(p),
        turno: p.turno_id,
        equipa: rt ? emRT(p) : emCordas(p),
      });
    }
  }
  function fecho(d) {
    ate(d);
    const conhecido = d >= desde;
    const todos = h
      .todos("profiles", d)
      .filter((p) => p.ativo && (grupo(p, turno) || (!turno && externo(p))))
      .sort(ordemNumero);
    const pessoas = todos.filter(interno),
      moves = h.todos("manobras", d).filter((m) => m.ativo !== false);
    const mc = moves.filter((m) => !isSpecialMove(m)),
      mt = moves.filter(isSpecialMove);
    const geral = prontidao(pessoas, moves, estado, d);
    const rc = prontidao(pessoas, mc, estado, d),
      rt = prontidao(pessoas, mt, estado, d);
    const porPessoa = new Map(
      geral.individuais.map(({ p, valor }) => [
        p.id,
        {
          valor,
          chave: moves
            .filter((m) => aplicavel(p, m))
            .map((m) => m.id + ":" + isSpecialMove(m))
            .sort()
            .join("|"),
        },
      ]),
    );
    const lacunas = new Map(
      mc.map((m) => [
        m.id,
        new Set(rc.individuais.filter(({ p }) => antiga(resultado(p, m, estado, d), d)).map((x) => x.p.id)),
      ]),
    );
    const turnos = h
      .todos("turnos", d)
      .filter((t) => !turno || igual(t.id, turno))
      .sort((a, b) => a.id - b.id);
    return { d, conhecido, todos, pessoas, moves, mc, mt, geral, rc, rt, porPessoa, lacunas, turnos };
  }
  const anterior = fecho(menos(inicio, 1));
  const continuidade = new Map(),
    integrantes = new Set(),
    rtPeriodo = new Set();
  for (const mes of meses) {
    mes.fecho = fecho(mes.fim);
    const fotos = h
      .datas(mes.inicio, mes.fim)
      .map((d) => h.todos("profiles", d).filter((p) => grupo(p, turno)));
    const cordas = fotos.map((ps) => new Set(ps.filter(emCordas).map((p) => p.id)));
    fotos
      .flat()
      .filter(emRT)
      .forEach((p) => rtPeriodo.add(p.id));
    const praticas = ativ.filter((x) => x.dia >= mes.inicio && !x.ext);
    mes.atividade = contar(praticas);
    mes.incerto = mes.inicio < desde || porAtribuir.some((d) => d >= mes.inicio && d <= mes.fim);
    mes.conflito = integral(mes.nota) && (mes.incerto || mes.atividade.n > 0);
    mes.suspenso = mes.completo && !mes.conflito && integral(mes.nota) && mes.nota.motivo === "operacional";
    mes.membrosCompletos = 0;
    const ativos = new Set(praticas.filter((x) => !x.rt && x.equipa).map((x) => x.id));
    for (const id of new Set(cordas.flatMap((s) => [...s]))) {
      integrantes.add(id);
      const z = continuidade.get(id) || { id, completos: 0, parciais: 0, praticou: 0 };
      if (mes.completo && cordas.every((s) => s.has(id))) {
        z.completos++;
        mes.membrosCompletos++;
        if (ativos.has(id)) z.praticou++;
      } else z.parciais++;
      continuidade.set(id, z);
    }
  }
  const fimMes = meses.at(-1),
    atual = fimMes.fecho;
  const base = anual ? meses[0].fecho : anterior;
  const { todos, pessoas, moves, turnos, mc, mt } = atual;
  const mesmos = [...atual.porPessoa.keys()].filter(
    (id) => atual.porPessoa.get(id).chave === base.porPessoa.get(id)?.chave,
  );
  const dif = (a, b) => (a == null || b == null ? null : a - b);
  const estavel =
    mesmos.length && atual.d !== base.d
      ? media(mesmos.map((id) => atual.porPessoa.get(id).valor - base.porPessoa.get(id).valor))
      : null;
  const delta = atual.d === base.d ? null : dif(atual.geral.valor, base.geral.valor);
  const cid = ativ.filter((x) => !x.ext),
    rc = cid.filter((x) => !x.rt && x.equipa),
    rt = cid.filter((x) => x.rt && x.equipa);
  const grupos = [
    contar(rc),
    contar(rt),
    contar(cid.filter((x) => !x.equipa)),
    contar(cid),
    contar(ativ.filter((x) => x.ext)),
  ];
  const porTurno = turnos.map((t) => {
    const ps = pessoas.filter((p) => igual(p.turno_id, t.id)),
      ativTurno = cid.filter((x) => igual(x.turno, t.id));
    const grupoRC = ps.filter(emCordas);
    return {
      t,
      geral: prontidao(ps, moves, estado, fim),
      rc: prontidao(ps, mc, estado, fim),
      rt: prontidao(ps, mt, estado, fim),
      atividade: contar(ativTurno),
      cordas: contar(ativTurno.filter((x) => !x.rt && x.equipa)),
      comPratica: grupoRC.filter((p) => mc.some((m) => recente(resultado(p, m, estado, fim), fim))).length,
    };
  });
  const pessoasRC = pessoas.filter(emCordas);
  const trimestres = meses.filter((m, i) => m.completo && i % 3 === 2 && m.fecho.conhecido);
  const manobras = mc
    .map((m) => {
      const casos = pessoasRC.map((p) => ({ p, ...resultado(p, m, estado, fim) }));
      const antigas = casos.filter((x) => antiga(x, fim));
      const alvos = turnos
        .map((t) => ({
          t,
          n: antigas.filter((x) => igual(t.id, x.p.turno_id)).length,
          total: pessoasRC.filter((p) => igual(p.turno_id, t.id)).length,
        }))
        .filter((t) => t.n)
        .sort((a, b) => b.n - a.n || a.total - b.total);
      const persistentes =
        trimestres.length === 4
          ? casos.filter((x) => trimestres.every((z) => z.fecho.lacunas.get(m.id)?.has(x.p.id))).length
          : null;
      return {
        m,
        n: casos.length,
        antigas: antigas.length,
        sem: casos.filter((x) => !x.data).length,
        alvos,
        persistentes,
        participantes: contar(rc.filter((r) => r.m === m.id)).pessoas,
        casos,
      };
    })
    .sort(
      (a, b) =>
        b.antigas - a.antigas ||
        (b.persistentes || 0) - (a.persistentes || 0) ||
        a.participantes - b.participantes ||
        a.m.nome.localeCompare(b.m.nome, "pt"),
    );
  const fichas = pessoasRC.map((p) => {
    const itens = manobras.map((m) => m.casos.find((c) => c.p.id === p.id));
    return {
      p,
      recente: itens.some((x) => recente(x, fim)),
      ultima: itens
        .map((x) => x.data)
        .filter(Boolean)
        .sort()
        .at(-1),
      antigas: itens.filter((x) => antiga(x, fim)).length,
      sem: itens.filter((x) => !x.data).length,
    };
  });
  const dispositivo = mt.length
    ? todos.filter(emRT).map((p) => ({ p, ...teleferico(p.id, estado.telePosData, fim) }))
    : [];
  function posicoes(g) {
    return [0, 1, 2, 3].map((i) => ({
      n: g.length,
      recentes: g.filter((x) => recente(x.pos[i], fim)).length,
      antigas: g.filter((x) => antiga(x.pos[i], fim)).length,
      sem: g.filter((x) => !x.pos[i].data).length,
    }));
  }
  const internas = dispositivo.filter((x) => !externo(x.p)),
    outras = dispositivo.filter((x) => externo(x.p));
  const origens = [...new Set(outras.map((x) => origem(x.p)))].map((nome) => ({
    nome,
    pos: posicoes(outras.filter((x) => origem(x.p) === nome)),
  }));
  const grelha = turnos.map((t) => ({
    nome: t.nome,
    pos: posicoes(internas.filter((x) => igual(x.p.turno_id, t.id))),
  }));
  // O vínculo e o acompanhamento são os do fecho. Só as datas documentais
  // podem ser corrigidas em reemissão, sem criar uma qualificação retroativa.
  const datasCurso = new Map();
  for (const [id, t, d] of f.cursos) {
    const key = id + ":" + t;
    if (civil(d) && d <= fim && d > (datasCurso.get(key) || "")) datasCurso.set(key, d);
  }
  const acompanhados = todos.map((p) => {
    const perfil = { ...p };
    for (const t of ["ra", "ru", "rt"]) {
      const key = p.id + ":" + t;
      if (datasCurso.has(key) && segue(p, t)) perfil["curso_" + t] = datasCurso.get(key);
    }
    return perfil;
  });
  const formacao = planoCursos(acompanhados, fim).map((x) => ({
    ...x,
    classe: x.dias == null ? 5 : x.dias < 0 ? 4 : x.dias <= 30 ? 0 : x.dias <= 60 ? 1 : x.dias <= 90 ? 2 : 3,
  }));
  const prazos = [0, 1, 2, 3, 4, 5].map((i) => formacao.filter((x) => x.classe === i).length);
  const pendentes = todos.filter((p) => membroCID(p) && p.cordas_definido === false).length;
  return {
    f,
    meses,
    atual,
    base,
    delta,
    estavel,
    mesmos: mesmos.length,
    turnos: porTurno,
    grupos,
    integrantes: integrantes.size,
    rtPeriodo: rtPeriodo.size,
    continuidade: lista(continuidade).map((x) => ({ ...x, p: h.obter("profiles", x.id, fim) })),
    manobras,
    fichas,
    dispositivo,
    origens,
    grelha,
    internas: posicoes(internas),
    outras: posicoes(outras),
    formacao,
    prazos,
    renovacoes: anual ? prazosAnuais(f, h) : null,
    pendentes,
    porAtribuir: porAtribuir.length,
    parciais: inicio < desde || porAtribuir.length > 0,
    diasPorAtribuir: distintos(porAtribuir),
    // Antes do primeiro retrato não fazer atribuições nem inferir equipas ou cursos.
    arquivoParcial:
      fim < desde && !turno
        ? {
            ...contar(semComposicao),
            tardios: semComposicao.filter((x) => x.entrada > fim).length,
            linhas: (anual ? [1, 2, 3, 4] : [null, 1, 2, 3, 4]).map((k) => {
              const itens = semComposicao.filter((x) =>
                anual ? Math.ceil(Number(x.dia.slice(5, 7)) / 3) === k : (x.pos ?? null) === k,
              );
              return { k, ...contar(itens) };
            }),
            posicoes: [1, 2, 3, 4].map((pos) => contar(semComposicao.filter((x) => x.pos === pos))),
          }
        : null,
    aberto: !fimMes.completo || (anual && meses.length < 12),
    retroativos: ativ.filter((x) => x.entrada > fim).length,
    podeSuspender: !anual && inicio >= desde && !porAtribuir.length && !cid.length,
  };
}
