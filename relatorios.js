import { escape as e, formatDate as data } from "./utils.js";

import { origem, estados } from "./efetivo.js";
import { motivos, integral } from "./balanco.js";

const pos = ["Resgatador 1", "Resgatador 2", "Terra", "VE"];
const meses =
  "Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro".split(" ");
const mes = (d) => meses[+d.slice(5, 7) - 1];
const pct = (v, ok = true) => (!ok ? "N/D" : v == null ? "—" : v.toFixed(1).replace(".", ",") + "%");
const pp = (v) =>
  v == null
    ? "N/D"
    : (v >= 0.05 ? "+" : "") + (Math.abs(v) < 0.05 ? 0 : v).toFixed(1).replace(".", ",") + " p.p.";
const ratio = (x, n, ok = true) => (!ok ? "N/D" : n ? x + "/" + n : "—");
const h = (t) => "<h3>" + t + "</h3>";
const nota = (t) => '<p class="rp-sub">' + t + "</p>";
const destaque = (titulo, t) => '<div class="rp-contexto"><b>' + titulo + "</b><p>" + t + "</p></div>";
const info = (t, v) => '<details class="rp-interno"><summary>' + t + "</summary>" + v + "</details>";
const linhas = (
  c,
  l,
  id = "",
) => `<div class="rp-scroll" tabindex="0" role="region" aria-label="${e(c[0])}"><table data-quadro="${id}">
<thead><tr>${c.map((x) => '<th scope="col">' + x + "</th>").join("")}</tr></thead><tbody>${l.map(([a, ...b]) => '<tr><th scope="row">' + a + "</th>" + b.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
const numero = (p) => e(p?.numero_operacional || "Sem n.º");
const cobertura = (x) => ratio(x.recentes, x.n);
const kpi = (l, v, b) => `<div><span>${l}</span><strong>${v}</strong><small>${b}</small></div>`;
const estadoMes = (m) =>
  m.conflito
    ? "Rever fecho"
    : m.incerto
      ? "Parcial"
      : !m.completo
        ? "Em curso"
        : m.nota?.estado === "suspenso"
          ? "Suspensão"
          : m.nota?.estado === "sem_treino"
            ? "Sem treino"
            : m.nota?.estado === "condicionado"
              ? "Condicionado"
              : m.atividade.n
                ? "Com prática"
                : "Por confirmar";

export function contexto(r, n) {
  const { meses, grupos, parciais, f } = r;
  const motivo = motivos[n.motivo];
  let titulo = "Atividade registada",
    texto = "";
  if (!r.atual.conhecido) {
    const cond = r.meses.filter((m) => m.nota?.estado === "condicionado" && m.nota.motivo === "operacional");
    const texto =
      (motivo ? e(motivo) + ". " : "") +
      (cond.length
        ? "Meses com condicionamentos operacionais comunicados pela chefia · " +
          cond.map((m) => mes(m.inicio).toLowerCase()).join(", ") +
          ". "
        : "");
    return destaque(
      "Enquadramento do período",
      texto + e(n.texto || "O histórico disponível permite apenas uma leitura parcial da atividade."),
    );
  }
  if (f.anual) {
    const validos = meses.filter((m) => m.completo && !m.incerto);
    const c = validos.filter((m) => !m.conflito && integral(m.nota));
    const inc = validos.filter((m) => !m.atividade.n && !integral(m.nota));
    const oper = validos.filter((m) => !m.conflito && m.nota?.motivo === "operacional");
    const lista = (arr) => new Intl.ListFormat("pt-PT").format(arr.map((x) => mes(x.inicio).toLowerCase()));
    titulo = "Enquadramento do ano";
    texto = `Meses completos com prática documentada · ${validos.filter((m) => m.atividade.n).length} em ${validos.length}. `;
    if (c.length) texto += "A chefia confirmou que não houve instrução em " + lista(c) + ". ";
    if (oper.length) texto += "O serviço operacional condicionou a instrução em " + lista(oper) + ". ";
    if (inc.length) texto += "Falta confirmar a atividade de " + lista(inc) + ". ";
    if (meses.some((m) => m.conflito)) texto += "Há fechos mensais a rever após correções. ";
    if (meses.length > validos.length) texto += "Os meses parciais ficam fora desta contagem. ";
    if (motivo) texto += "Enquadramento anual · " + e(motivo) + ". ";
  } else if (integral(n) && r.podeSuspender) {
    titulo = n.estado === "suspenso" ? "Instrução suspensa" : "Sem instrução no mês";
    texto = motivo
      ? e(motivo) + ". "
      : n.estado === "suspenso"
        ? "Motivo por indicar. "
        : "A chefia confirmou que não se realizou instrução. ";
  } else {
    if (n.estado === "condicionado") {
      titulo = "Instrução condicionada";
      texto = e(motivo || "Motivo por indicar") + ". ";
    }
    if (parciais) texto += "Só se apresenta a atividade com vínculo comprovado. ";
    else if (!grupos[3].n) {
      if (!motivo) titulo = "Sem prática registada";
      texto +=
        "Não há registos de prática no âmbito selecionado. É necessário confirmar se a instrução se realizou. ";
    } else if (!motivo)
      texto +=
        "Os dias de prática e os participantes são contados uma vez no total, mesmo quando houve várias manobras. ";
  }
  return destaque(titulo, texto + e(n.texto));
}

function orientar(r) {
  const { atual, manobras, grelha, prazos, pendentes, parciais } = r;
  const itens = [];
  if (parciais || !atual.conhecido)
    itens.push([
      "Confirmar a cobertura histórica",
      "Conferir as datas e a composição das equipas antes de estabelecer metas comparativas.",
    ]);
  const recorrente =
    r.f.anual &&
    [...manobras].filter((x) => x.persistentes > 0).sort((a, b) => b.persistentes - a.persistentes)[0];
  const m = recorrente || manobras.find((x) => x.antigas);
  if (m) {
    const t = m.alvos[0];
    itens.push([
      "Cordas · " + e(m.m.nome),
      recorrente
        ? `${m.persistentes} elementos chegaram aos quatro fechos trimestrais com a última prática há pelo menos seis meses. Prever um ciclo de revisão no próximo trimestre, com datas alternativas para acomodar o serviço.`
        : `Última prática há pelo menos seis meses para ${m.antigas} de ${m.n} elementos. ${t ? "Propor a retoma em " + e(t.t.nome) + " (" + t.n + " de " + t.total + "), na primeira oportunidade operacional." : ""}`,
    ]);
  } else if (pendentes)
    itens.push([
      "Cordas · confirmar participação",
      `Os chefes de turno têm ${pendentes} decisões de inclusão por registar.`,
    ]);
  const lacuna = grelha
    .flatMap((g) => g.pos.map((v, i) => ({ ...v, i, nome: g.nome })))
    .filter((x) => x.n > x.recentes)
    .sort((a, b) => a.recentes / a.n - b.recentes / b.n || a.i - b.i || b.n - a.n)[0];
  if (lacuna)
    itens.push([
      "Teleférico · " + pos[lacuna.i],
      `${e(lacuna.nome)} · ${lacuna.recentes} de ${lacuna.n} com prática documentada nos últimos 90 dias. Confirmar os registos e diversificar a rotação na próxima instrução.`,
    ]);
  if (prazos[4] || prazos[0] || prazos[5])
    itens.push([
      "Formação · acompanhamento",
      r.f.anual && r.renovacoes && !parciais
        ? `Revalidações concluídas com atraso · ${r.renovacoes.tarde}. Por concluir · ${r.renovacoes.pendente}. Reservar vagas para os ${prazos[0] + prazos[1] + prazos[2]} cursos que atingem o prazo nos próximos 90 dias.`
        : `Cursos caducados · ${prazos[4]}. Com termo até 30 dias · ${prazos[0]}. Datas por confirmar · ${prazos[5]}. Rever os processos com o Chefe das Cordas.`,
    ]);
  if (!itens.length)
    itens.push([
      "Planeamento da instrução",
      "Rever os registos com os chefes de turno e programar a próxima rotação em função da disponibilidade operacional.",
    ]);
  return (
    h(r.f.anual ? "Prioridades para o próximo ciclo de instrução" : "Propostas para o mês seguinte") +
    itens
      .slice(0, 3)
      .map(([k, v], i) => `<div class="rp-proposta"><i>0${i + 1}</i><div><b>${k}</b><p>${v}</p></div></div>`)
      .join("")
  );
}

function evolucao(r) {
  const { meses, delta, estavel, mesmos, f } = r;
  const dif =
    delta == null
      ? "Sem dois fechos comparáveis."
      : `Variação de ${pp(delta)} ${f.anual ? "desde janeiro" : "face ao mês anterior"}. ` +
        (estavel == null
          ? "Sem grupo comum comparável."
          : `Para os mesmos ${mesmos} operacionais, com as mesmas manobras aplicáveis, a variação foi de ${pp(estavel)}`);
  if (!f.anual) return nota(dif);
  return (
    h("Evolução da prontidão documentada") +
    `<div class="rp-grafico">${meses.map(({ fecho: x, inicio, completo }) => `<div><strong>${x.geral.valor == null ? pct(null, x.conhecido) : Math.round(x.geral.valor)}</strong><i style="height:${x.geral.valor == null ? 0 : Math.max(1, x.geral.valor * 0.75)}px"></i><span>${mes(inicio).slice(0, 3)}${completo ? "" : "*"}</span></div>`).join("")}</div>` +
    nota("Percentagem em cada fecho. " + dif + (r.aberto ? " * Período em curso." : ""))
  );
}
function sintese(r, n) {
  const { atual: x, f, grupos: g, parciais } = r,
    ok = x.conhecido;
  const ind = (l, b) => kpi(l, pct(b.valor, ok), ok ? b.elegiveis + " elegíveis" : "Histórico insuficiente");
  const linhasGrupo = g
    .slice(0, f.turno ? 4 : 5)
    .map((b, i) => [
      [
        "Cordas · equipa",
        "Teleférico · CID",
        "Fora das equipas",
        "Total CID",
        "Teleférico · outras companhias",
      ][i],
      ...[b.pessoas, b.dias, b.n].map((v) => (parciais && !v ? "N/D" : v)),
    ]);
  const detalhe = info(
    "Atividade por turno e origem",
    linhas(
      ["Âmbito", "Pessoas", "Dias", "Registos"],
      [
        ...r.turnos.map((y) => [e(y.t.nome), y.atividade.pessoas, y.atividade.dias, y.atividade.n]),
        ...linhasGrupo,
      ],
      "atividade",
    ) +
      nota(
        "As transferências podem fazer a mesma pessoa aparecer em mais de um turno. Registos introduzidos após o fim do período · " +
          r.retroativos +
          ".",
      ),
  );
  return (
    `<div class="rp-kpis">${ind("Prontidão geral", x.geral)}${ind("Cordas", x.rc)}${ind("Teleférico CID", x.rt)}${kpi("Participantes CID", parciais && !g[3].n ? "N/D" : g[3].pessoas, parciais ? "cobertura parcial" : g[3].dias + " dias com prática")}</div>` +
    contexto(r, n) +
    evolucao(r) +
    (!f.anual
      ? h("Participação na instrução") +
        linhas(["Âmbito", "Pessoas", "Dias", "Registos"], linhasGrupo) +
        nota("Cada posição ou manobra é um registo individual. O número de sessões não está disponível.")
      : "") +
    detalhe +
    orientar(r) +
    nota(
      "A prontidão mede a atualidade da prática registada. A disponibilidade para o serviço e a aptidão operacional exigem avaliação própria.",
    ) +
    (parciais
      ? nota(
          "Histórico parcial · " +
            r.porAtribuir +
            " registos em " +
            r.diasPorAtribuir +
            " dias sem atribuição segura na base. N/D indica informação insuficiente.",
        )
      : "")
  );
}

function cordas(r) {
  const { atual: x, f, manobras, turnos, parciais } = r;
  const turno = linhas(
    ["Turno", "Índice geral", "Cordas", "Equipa", "Com prática em 90 dias"],
    turnos.map((y) => [
      e(y.t.nome),
      pct(y.geral.valor),
      pct(y.rc.valor),
      y.rc.elegiveis,
      ratio(y.comPratica, y.rc.elegiveis),
    ]),
    "m",
  );
  const quadro = (ms) =>
    linhas(
      ["Manobra", "Participantes", "≥ 6 meses", "Sem registo", ...(f.anual ? ["Persistentes"] : [])],
      ms.map((z) => [
        e(z.m.nome),
        parciais ? "N/D" : z.participantes,
        ratio(z.antigas, z.n),
        z.sem,
        ...(f.anual ? [z.persistentes ?? "N/D"] : []),
      ]),
      "cordas",
    );
  const cont = r.continuidade.filter((y) => y.completos);
  const total = cont.reduce((s, y) => s + y.completos, 0);
  const obs = cont.reduce((s, y) => s + y.praticou, 0);
  const condicionados = r.meses.filter((m) => m.suspenso).reduce((s, m) => s + m.membrosCompletos, 0);
  const antigos = r.fichas.filter((f) => f.ultima && !f.recente).length;
  const sem = r.fichas.filter((f) => !f.ultima).length;
  const comTreino = r.manobras.filter((m) => m.participantes).length;
  const baixas = [...manobras].sort((a, b) => a.participantes - b.participantes || b.antigas - a.antigas);
  const min = baixas[0]?.participantes,
    iguais = baixas.filter((m) => m.participantes === min);
  const coberturaRC =
    h("Alcance da instrução") +
    (parciais
      ? ""
      : nota(
          `Das ${manobras.length} manobras ativas no fecho, ${comTreino} tiveram prática registada pela equipa.` +
            (comTreino
              ? ` Menor participação · ${e(iguais[0].m.nome)}${iguais.length > 1 ? " e mais " + (iguais.length - 1) + " com o mesmo valor" : ""} (${min} ${min === 1 ? "participante" : "participantes"}).`
              : ""),
        )) +
    nota(
      `Equipa no fecho · ${antigos} com última prática anterior à janela de 90 dias e ${sem} sem qualquer prática documentada em Cordas. Confirmar o histórico antes de planear a retoma.`,
    );
  const continuidade = f.anual
    ? destaque(
        "Regularidade da instrução",
        parciais || !total
          ? "Não há meses completos suficientes para avaliar a continuidade."
          : `Em ${obs} de ${total} meses individuais completos em equipa houve prática registada. Cada mês completo de cada elemento conta uma vez.${condicionados ? " Destes, " + condicionados + " coincidiram com suspensão por compromissos operacionais." : ""}`,
      )
    : "";
  const detalhes =
    info(
      "Consultar todas as manobras · " + manobras.length,
      quadro(manobras) +
        manobras
          .map((z) =>
            info(
              e(z.m.nome),
              linhas(
                ["N.º", "Turno", "Última prática"],
                z.casos.map((c) => [
                  numero(c.p),
                  "T" + e(c.p.turno_id),
                  c.data ? data(c.data) : "Sem registo",
                ]),
              ),
            ),
          )
          .join(""),
    ) +
    info(
      "Acompanhamento individual · Cordas",
      linhas(
        ["N.º", "Turno", "Última prática", "≥ 6 meses", "Sem registo"],
        r.fichas.map((z) => [numero(z.p), "T" + e(z.p.turno_id), data(z.ultima), z.antigas, z.sem]),
      ),
    ) +
    (f.anual
      ? info(
          "Continuidade por operacional",
          linhas(
            ["N.º", "Com prática", "Completos", "Parciais"],
            r.continuidade.map((y) => [numero(y.p), y.praticou, y.completos, y.parciais]),
          ),
        )
      : "");
  return (
    destaque(
      "Participação na equipa de Cordas",
      parciais
        ? "Histórico insuficiente para calcular uma taxa de participação."
        : !r.integrantes
          ? "Sem elementos na equipa durante o período."
          : `${r.grupos[0].pessoas} de ${r.integrantes} operacionais treinaram enquanto integravam a equipa. Incluem-se entradas e saídas no período. No fecho, a equipa tinha ${x.rc.elegiveis} elementos.`,
    ) +
    (x.conhecido
      ? h("Situação no fecho por turno") +
        turno +
        nota(
          "A cobertura a 90 dias considera pelo menos uma manobra de Cordas. Decisões de inclusão por registar · " +
            r.pendentes +
            ".",
        )
      : "") +
    (x.conhecido && x.rc.elegiveis
      ? h("Manobras a acompanhar") +
        quadro(manobras.slice(0, 4)) +
        nota(
          "A ordenação privilegia o número de elementos com última prática conhecida há seis ou mais meses. Os casos sem registo ficam separados." +
            (f.anual
              ? " Persistentes são os mesmos elementos nessa condição nos quatro fechos trimestrais."
              : ""),
        ) +
        coberturaRC +
        continuidade +
        detalhes
      : destaque(
          x.conhecido ? "Sem elegíveis no fecho" : "Histórico insuficiente",
          "Os indicadores por manobra dependem da composição documentada da equipa.",
        )) +
    (f.anual
      ? info(
          "Doze meses · valores e enquadramento",
          linhas(
            ["Mês", "Geral", "Cordas", "Teleférico", "Pessoas CID", "Situação"],
            r.meses.map((m) => [
              mes(m.inicio),
              ...[m.fecho.geral, m.fecho.rc, m.fecho.rt].map((z) => pct(z.valor, m.fecho.conhecido)),
              m.incerto ? "N/D" : m.atividade.pessoas,
              estadoMes(m),
            ]),
          ),
        )
      : "") +
    nota(
      "Cada elegível tem o mesmo peso na média geral. A prática sem registo vale zero no índice documental. O traço indica ausência de elegíveis.",
    )
  );
}

function tele(r) {
  const { atual: x, f, grelha, internas, outras, formacao, renovacoes: s, prazos: b } = r;
  if (!x.conhecido)
    return (
      destaque(
        "Histórico insuficiente",
        "O enquadramento das fichas e das qualificações à data de fecho não está documentado. Não é possível apurar a cobertura nem a validade dos cursos.",
      ) + nota("Composição disponível desde " + data(f.desde) + ".")
    );
  const grelhaRT = (zs) =>
    linhas(
      ["Âmbito", "Resg. 1", "Resg. 2", "Terra", "VE"],
      zs.map((z) => [e(z.nome), ...z.pos.map(cobertura)]),
      "rt",
    );
  const n = formacao.length;
  const form = (ls) => [
    ls.length,
    ls.filter((z) => z.classe < 4).length,
    ...[4, 5].map((i) => ls.filter((z) => z.classe === i).length),
  ];
  const posicoes = info(
    "Prática por posição e operacional",
    linhas(
      ["Posição CID", "Em 90 dias", "≥ 6 meses", "Sem registo"],
      internas.map((z, i) => [pos[i], z.recentes, z.antigas, z.sem]),
      "posicoes",
    ) +
      linhas(
        ["N.º", "Origem", ...pos],
        r.dispositivo.map((z) => [
          numero(z.p),
          z.p.role === "externo" ? e(origem(z.p)) : "T" + e(z.p.turno_id),
          ...z.pos.map((y) => data(y.data)),
        ]),
      ) +
      (r.origens.length ? grelhaRT(r.origens) : ""),
  );
  const ag = formacao.filter(
    (z) => z.classe === 0 && z.estado === "agendado" && z.prevista >= f.fim && z.prevista <= z.fim,
  ).length;
  return (
    h("Teleférico · cobertura nos últimos 90 dias") +
    grelhaRT([
      ...grelha,
      ...(f.turno
        ? []
        : [
            { nome: "Total CID", pos: internas },
            { nome: "Outras companhias", pos: outras },
          ]),
    ]) +
    nota(
      "Pessoas com prática na posição sobre o efetivo do dispositivo no fecho. Resgatador 1 pesa 50% no índice. As outras três posições repartem o restante.",
    ) +
    nota(
      "Participação na equipa CID no período · " +
        ratio(r.grupos[1].pessoas, r.rtPeriodo, !r.parciais) +
        (f.turno
          ? ""
          : ". Participantes de outras companhias · " + (r.parciais ? "N/D" : r.grupos[4].pessoas)) +
        ".",
    ) +
    posicoes +
    h("Formação · cursos em acompanhamento") +
    linhas(
      ["Curso", "Total", "Válidos", "Caducados", "Sem data"],
      [
        ...["ra", "ru", "rt"].map((t) => [t.toUpperCase(), ...form(formacao.filter((z) => z.t === t))]),
        ["Total", ...form(formacao)],
      ],
    ) +
    nota(
      "Inclui fichas sem equipa" +
        (f.turno ? " do turno." : " e de outras companhias.") +
        " O RA dispensa a revalidação do RU. Cada curso mantém a validade até ao fim do dia indicado.",
    ) +
    h("Prazos dos cursos válidos") +
    linhas(["0–30 dias", "31–60 dias", "61–90 dias", "Mais de 90 dias"], [b.slice(0, 4)]) +
    nota("Agendamentos dentro do prazo para os próximos 30 dias · " + ag + " de " + b[0] + ".") +
    (s
      ? destaque(
          "Revalidações com prazo original no período",
          r.parciais
            ? "Histórico parcial. O cumprimento anual não pode ser confirmado."
            : `Dentro do prazo · ${s.prazo}. Concluídas com atraso · ${s.tarde}. Por concluir · ${s.pendente}. Por confirmar · ${s.incerto}.`,
        )
      : "") +
    info(
      "Cursos e processos individuais · " + n,
      linhas(
        ["N.º", "Origem", "Curso", "Válido até", "Situação"],
        formacao.map((z) => [
          numero(z.p),
          e(origem(z.p)),
          z.t.toUpperCase(),
          z.fim ? data(z.fim) : "Sem data",
          e(estados[z.estado] || "Por confirmar"),
        ]),
      ),
    ) +
    '<div class="rp-assina">O Chefe das Cordas</div>'
  );
}
function atividadeAnterior(r) {
  const a = r.arquivoParcial;
  if (!a)
    return destaque(
      "Turno sem composição histórica confirmada",
      "Consulta o âmbito Companhia para ver a atividade agregada do sistema. Não há atribuição segura por turno.",
    );
  const f = r.f,
    modo = f.anual;
  const dados = a.linhas.map((x) => [
    modo ? x.k + ".º trimestre" : x.k ? pos[x.k - 1] : "Sem posição",
    x.pessoas,
    x.dias,
    x.n,
  ]);
  const posicao = modo
    ? h("Teleférico · registos por posição") + linhas(pos, [a.posicoes.map((p) => p.n)])
    : "";
  return (
    h("Atividade documentada · todas as origens") +
    nota(
      "O quadro inclui a CID e outras companhias em conjunto. Cada pessoa e cada dia contam uma única vez no total.",
    ) +
    linhas(
      [modo ? "Período" : "Posição", "Pessoas", "Dias", "Registos"],
      [...dados, ["Total", a.pessoas, a.dias, a.n]],
    ) +
    posicao +
    nota(
      "Um registo corresponde a uma prática individual. A ausência de registos não demonstra que a instrução tenha sido suspensa. Registos introduzidos após o período · " +
        a.tardios +
        ".",
    )
  );
}
export function apresentarRelatorio(r, doc, n) {
  const { f, atual } = r;
  const amb = f.turno ? atual.turnos[0]?.nome || "T" + f.turno : "Companhia";
  const titulo = f.anual ? f.inicio.slice(0, 4) : mes(f.inicio) + " de " + f.inicio.slice(0, 4);
  const ed = doc.versao
    ? "Emissão " + doc.versao
    : r.aberto || f.fim === doc.hoje
      ? "Provisório"
      : "Pré-visualização";
  const cab = `<div class="rp-cab"><img src="./icons/resgate.svg" alt="" width="43" height="43"><div><b>CID-Resgate</b><span>Relatório ${f.anual ? "anual" : "mensal"} · ${e(amb)}</span></div><div><b>${doc.teste ? "Dados fictícios · " : ""}${ed}</b><span>${data(f.inicio)} a ${data(f.fim)}</span></div></div>`;
  const paginas = atual.conhecido
    ? [
        ["Síntese para a chefia", titulo, sintese(r, n)],
        ["Instrução", "Resgate com cordas", cordas(r)],
        ["Dispositivo e qualificações", "Teleférico e formação", tele(r)],
      ]
    : [
        [
          "Síntese parcial para a chefia",
          titulo,
          contexto(r, n) +
            atividadeAnterior(r) +
            h("Limites da informação disponível") +
            tele(r) +
            destaque(
              "Próximo passo",
              "Conferir os registos na auditoria e solicitar às chefias a confirmação da composição e da atividade à data. A prontidão e as variações ficam por apurar.",
            ),
        ],
      ];
  return `<article class="relatorio rp-doc" data-inicio="${f.inicio}" data-fim="${f.fim}">${paginas
    .map(
      ([label, title, body], i) => `
 <section class="rp-pagina">${cab}<div class="rp-rubrica">0${i + 1} · ${label}</div><h2>${title}</h2>${body}
 <div class="rp-rodape"><span>CID-Resgate · ${titulo} · ${data(doc.data)}</span><b>0${i + 1} / 0${paginas.length}</b></div></section>`,
    )
    .join("")}</article>`;
}
