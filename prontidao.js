import { civil, hoje, mesesCompletos } from "./datas.js";
import { estadoFromMonths, isSpecialMove, pairKey } from "./utils.js";

export const posicoes = [1,2,3,4];
const pontos = { g:100, y:75, r:50, k:25 };
const contagens = () => ({ g:0, y:0, r:0, k:0 });
// Apenas os retratos históricos anteriores à R10 dependem das datas dos cursos.
export const emCordas=p=>p.role!=="externo" && (p.equipa_cordas ?? !p.so_teleferico);
export const emRT=p=>p.equipa_rt ?? !!(p.tem_rt || p.curso_rt);
// O efetivo pode treinar mesmo sem integrar qualquer média de prontidão.
export const membroCID=p=>p.ativo && p.turno_id!=null && ["operacional","chefe_turno"].includes(p.role);
export const interno=p=>membroCID(p) && (emCordas(p)||emRT(p));
export const porDefinir=p=>membroCID(p) && p.cordas_definido===false;
export const estadoCordas=p=>porDefinir(p)?"Por definir":emCordas(p)?"Integra":"Não integra";
export const podeTreinar=(p,m)=>membroCID(p) && m.ativo!==false && (!isSpecialMove(m)||emRT(p));
export const temRT=emRT;
export const aplicavel=(p,m)=>m.ativo!==false && (isSpecialMove(m)?emRT(p):emCordas(p));
export const percentagem = pct => pct == null ? "—" : Math.round(pct) + "%";
export function corIndice(valor) {
  if (valor == null) return "none";
  const n = Math.round(valor);
  return n >= 75 ? "g" : n >= 50 ? "y" : n >= 25 ? "r" : "k";
}

// Mantém o valor sem arredondamento até à apresentação. O zero é uma observação válida.
export const media = valores => {
  const validos = valores.filter(Number.isFinite);
  return validos.length ? validos.reduce((s,n) => s+n,0) / validos.length : null;
};

export function pratica(data, referencia = hoje()) {
  if (!civil(data) || data > referencia) return { data:null, cor:"k", valor:0 };
  const [cor] = estadoFromMonths(mesesCompletos(data,referencia));
  return { data, cor, valor:pontos[cor] };
}

export function teleferico(id, registos, referencia = hoje()) {
  const pos = posicoes.map(n => pratica(registos.get(id + "-" + n),referencia));
  const valor = (3 * pos[0].valor + pos[1].valor + pos[2].valor + pos[3].valor) / 6;
  return { valor, cor:corIndice(valor), pos, emFalta:posicoes.filter(n => !pos[n-1].data) };
}

export function resultado(p, m, estado, referencia = hoje()) {
  return isSpecialMove(m) ? teleferico(p.id,estado.telePosData,referencia)
    : pratica(estado.latestAll.get(pairKey(p.id,m.id)),referencia);
}

export function selecionar(pessoas, selecao) {
  return pessoas.filter(p => interno(p) && (!selecao?.size || selecao.has(String(p.id))));
}

// Cada pessoa pesa uma vez. Dentro da sua média cada manobra aplicável pesa uma vez.
export function prontidao(pessoas, manobras, estado, referencia = hoje()) {
  const cores = contagens(), varp = contagens(), individuais = [];
  let total = 0;
  for (const p of pessoas) {
    if (!interno(p)) continue;
    const praticas = manobras.filter(m => aplicavel(p,m)).map(m => resultado(p,m,estado,referencia));
    if (!praticas.length) continue;
    const valor = media(praticas.map(item => item.valor));
    individuais.push({ p, valor, pct:Math.round(valor) });
    varp[corIndice(valor)]++;
    for (const item of praticas) { cores[item.cor]++; total++; }
  }
  const valor = media(individuais.map(x => x.valor));
  return { ...cores, varp, individuais, total, elegiveis:individuais.length,
    valor, pct:valor == null ? null : Math.round(valor) };
}

export const criarEstado = () => ({ latestAll:new Map(), telePosData:new Map() });
export function acumular(estado, r, referencia) {
  const data = r.realizado_em;
  if (!civil(data)) throw new Error("Data de treino inválida.");
  if (data > referencia) return;
  const chave = pairKey(r.user_id,r.manobra_id);
  if (data > (estado.latestAll.get(chave) || "")) estado.latestAll.set(chave,data);
  if (posicoes.includes(r.posicao)) {
    const k = r.user_id + "-" + r.posicao;
    if (data > (estado.telePosData.get(k) || "")) estado.telePosData.set(k,data);
  }
}
