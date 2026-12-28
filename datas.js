// As datas civis da aplicação seguem a hora de Lisboa, mesmo fora de Portugal.
const zona = "Europe/Lisbon";
const dia = new Intl.DateTimeFormat("sv-SE", { timeZone: zona, year:"numeric", month:"2-digit", day:"2-digit" });
const hora = new Intl.DateTimeFormat("pt-PT", { timeZone: zona, hour:"2-digit", hourCycle:"h23" });
export const hoje = (instante = new Date()) => dia.format(instante);
export const iso = (ano, mes, dia) => new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);
export const civil = valor => /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
  Number(valor.slice(0,4)) >= 1000 && iso(...valor.split("-").map(Number)) === valor;
export const diaSeguinte = valor => {
  const [a,m,d] = valor.split("-").map(Number);
  return iso(a,m,d+1);
};

export function inicioLisboa(data) {
  if (!civil(data)) throw new RangeError("Data inválida.");
  // Em Lisboa a mudança de hora ocorre depois da meia-noite local.
  const utc = new Date(data + "T00:00:00Z");
  return new Date(+utc - Number(hora.format(utc)) * 3600000).toISOString();
}

export function somarMeses(data, meses) {
  const [a,m,d] = data.split("-").map(Number);
  const ultimo = iso(a, m + meses + 1, 0);
  return ultimo.slice(0,8) + String(Math.min(d,Number(ultimo.slice(8)))).padStart(2,"0");
}

export function mesesCompletos(inicio, fim) {
  const n = (Number(fim.slice(0,4)) - Number(inicio.slice(0,4))) * 12
    + Number(fim.slice(5,7)) - Number(inicio.slice(5,7));
  return Math.max(0, n - Number(somarMeses(inicio, n) > fim));
}

export function validadeCurso(data, referencia = hoje()) {
  if (!civil(data) || data > referencia) return { cor: "k", fim: null, texto: "Sem data válida" };
  const fim = somarMeses(data, 48);
  const cor = referencia > fim ? "k" : referencia >= somarMeses(fim, -12) ? "r"
    : referencia >= somarMeses(fim, -24) ? "y" : "g";
  return { fim, cor, texto: { k:"Caducado", r:"Até 1 ano", y:"Até 2 anos", g:"Válido" }[cor] };
}

// Só o primeiro RU condiciona as datas iniciais de RA e RT. A data ativa é a mais recente.
export function limitesCurso(historico, tipo, modo, referencia = hoje()) {
  const datas = t => historico.filter(h => h.tipo === t).map(h => h.data).sort();
  const mesmas = datas(tipo);
  const anteriores = modo === "edit" ? mesmas.slice(0,-1) : mesmas;
  const primeiroRU = datas("ru")[0];
  const primeiraEspecializacao = [...datas("ra"), ...datas("rt")].sort()[0];
  const faltaRU = tipo !== "ru" && !primeiroRU && !mesmas.length;
  const min = anteriores.length ? diaSeguinte(anteriores.at(-1)) : tipo !== "ru" ? primeiroRU : null;
  const max = tipo === "ru" && !anteriores.length && primeiraEspecializacao
    ? [referencia, primeiraEspecializacao].sort()[0] : referencia;
  return { min, max, faltaRU };
}

export function periodo(modo, mes, ano, referencia = hoje()) {
  const mensal = modo === "mensal";
  const inicio = mensal ? mes + "-01" : String(ano) + "-01-01";
  if ((!mensal && modo !== "anual") || !civil(inicio) || inicio < "2000-01-01" || inicio > referencia)
    throw new RangeError("Escolhe um período válido, até à data de hoje.");
  const cortes = [];
  for (let k = mensal ? 11 : 4; k >= 0; k--) {
    const base = somarMeses(inicio, -k * (mensal ? 1 : 12));
    const [a,m] = base.split("-").map(Number);
    const fim = iso(a, m + (mensal ? 1 : 12), 0);
    cortes.push({ key: fim > referencia ? referencia : fim,
      label: mensal ? base.slice(5,7) + "/" + base.slice(2,4) : base.slice(0,4) });
  }
  return { inicio, fim: cortes.at(-1).key, cortes };
}
