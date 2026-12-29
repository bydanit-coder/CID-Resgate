// O planeamento é uma leitura dos indicadores existentes. Nunca cria treinos nem muda qualificações.
import { hoje, iso, periodo, validadeCurso } from "./datas.js";
import { aplicavel, interno, posicoes, prontidao, resultado, criarEstado, acumular } from "./prontidao.js";
import { isSpecialMove } from "./utils.js";

export const JANELA = 90;
const dia = 86400000;
export const diasEntre = (a,b) => (Date.parse(b) - Date.parse(a)) / dia;
export function inicioJanela(ref) {
  const [a,m,d] = ref.split("-").map(Number);
  return iso(a,m,d-JANELA+1);
}
export const nomePosicao = n => ["","1","2","T","VE"][n];
const compara = new Intl.Collator("pt-PT",{numeric:true,sensitivity:"base"});
const numero = p => String(p.numero_operacional || p.nome || p.id);
const porPessoa = (a,b) => compara.compare(numero(a.p),numero(b.p));
const porNecessidade = (a,b) => a.valor-b.valor || (a.data || "").localeCompare(b.data || "") ||
  Number(b.posicao === 1)-Number(a.posicao === 1) || compara.compare(a.nome,b.nome) || porPessoa(a,b);

export function prioridades(pessoas, manobras, estado, ref = hoje()) {
  const lista = [];
  for (const p of pessoas.filter(interno)) {
    for (const m of manobras) {
      if (!aplicavel(p,m)) continue;
      const atual = resultado(p,m,estado,ref);
      const praticas = isSpecialMove(m) ? atual.pos : [atual];
      for (const [i,r] of praticas.entries()) {
        if (r.cor === "g") continue;
        const posicao = atual.pos ? i+1 : null;
        const nome = posicao ? "Teleférico · posição " + nomePosicao(posicao) : m.nome;
        lista.push({ p, manobra:m.id, nome, posicao, ...r, dias:r.data ? diasEntre(r.data,ref) : null });
      }
    }
  }
  return lista.sort(porNecessidade);
}

// Mede pessoas distintas pela última prática. Uma pessoa pode aparecer em várias posições.
export function cobertura(pessoas, manobras, estado, ref = hoje()) {
  const tele = manobras.find(m => m.ativo !== false && isSpecialMove(m));
  if (!tele) return [];
  const grupo = pessoas.filter(p => interno(p) && aplicavel(p,tele));
  if (!grupo.length) return [];
  const inicio = inicioJanela(ref);
  return posicoes.map(n => {
    const semPraticaRecente = [];
    let semRegisto = 0;
    for (const p of grupo) {
      const dt = resultado(p,tele,estado,ref).pos[n-1].data;
      if (!dt) semRegisto++;
      if (!dt || dt < inicio) semPraticaRecente.push({p,data:dt});
    }
    semPraticaRecente.sort((a,b) => (a.data || "").localeCompare(b.data || "") || porPessoa(a,b));
    return { n, total:grupo.length, recentes:grupo.length-semPraticaRecente.length, semRegisto, semPraticaRecente };
  }).sort((a,b) => a.recentes-b.recentes || b.semRegisto-a.semRegisto || a.n-b.n);
}

// As contagens de registos só ficam disponíveis nos âmbitos em que o histórico é autorizado.
export function frequencias(pessoas, manobras, rows, ref) {
  const tele = manobras.find(m => m.ativo !== false && isSpecialMove(m));
  if (!tele) return null;
  const ids = new Set(pessoas.filter(p => interno(p) && aplicavel(p,tele)).map(p => String(p.id)));
  const inicio = inicioJanela(ref);
  const vistos = posicoes.map(() => new Set());
  for (const r of rows) {
    if (!ids.has(String(r.user_id)) || String(r.manobra_id)!==String(tele.id) ||
        !posicoes.includes(r.posicao) || !(r.realizado_em>=inicio && r.realizado_em<=ref)) continue;
    vistos[r.posicao-1].add(r.user_id + "/" + r.realizado_em);
  }
  return vistos.map(v => v.size);
}

export function prazos(pessoas, ref = hoje()) {
  const lista = [];
  for (const p of pessoas.filter(interno)) {
    // Mesma regra da lista de validades. O RA substitui o RU e o RT é independente.
    for (const tipo of [p.curso_ra ? "ra" : "ru","rt"]) {
      const data = p["curso_" + tipo];
      if (!data) continue;
      const { fim } = validadeCurso(data,ref);
      const dias = fim ? diasEntre(ref,fim) : null;
      const grupo = dias === null ? "verificar" : dias < 0 ? "caducado" : dias === 0 ? "hoje" :
        dias <= 30 ? "proximo" : dias <= JANELA ? "planear" : "valido";
      lista.push({ p,tipo,data,fim,dias,grupo });
    }
  }
  return lista.sort((a,b) => (a.fim || "").localeCompare(b.fim || "") || porPessoa(a,b) || a.tipo.localeCompare(b.tipo));
}

export function evolucao({ref=hoje(), rows, pessoas, manobras, hist=null, turno=null, pessoa=null}) {
  const cortes = periodo("mensal",ref.slice(0,7),null,ref).cortes.slice(-6);
  const regs = rows.filter(r => r.realizado_em <= ref).sort((a,b) => a.realizado_em.localeCompare(b.realizado_em));
  const estado = criarEstado();
  let i = 0;
  return cortes.map(({ key }) => {
    while (i < regs.length && regs[i].realizado_em <= key) acumular(estado,regs[i++],key);
    const base = hist?.composicao(key);
    const grupo = (base?.people || pessoas).filter(p => {
      if (pessoa != null && String(p.id) !== String(pessoa)) return false;
      if (turno != null && String(p.turno_id) !== String(turno)) return false;
      if (!base && p.criada_em && hoje(new Date(p.criada_em)) > key) return false;
      return interno(p);
    });
    const m = prontidao(grupo,base?.moves || manobras,estado,key);
    return { data:key, pct:m.pct, elegiveis:m.elegiveis, estimado:base ? base.estimado : key !== ref };
  });
}
