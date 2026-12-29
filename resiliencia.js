import {withTimeout} from "./utils.js";

const pausa = ms => new Promise(resolve=>setTimeout(resolve,ms));
export const ligado = () => globalThis.navigator?.onLine !== false;
const transitorio = r => [0,408,502,503,504].includes(r?.status) ||
  r instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(r?.message || r?.error?.message || "");

// Apenas para consultas sem efeitos. Uma repetição transitória, com prazo total.
export async function ler(consulta, prazo=15000, espera=500) {
  if (!ligado()) throw new Error("Sem ligação. Volta a tentar quando tiveres rede.");
  const cancelamento = new AbortController();
  const tentar = async () => {
    for (let tentativa=0; ;tentativa++) {
      if (cancelamento.signal.aborted || !ligado()) throw new Error("Consulta interrompida.");
      try {
        const pedido = consulta();
        const r = await (pedido.abortSignal ? pedido.abortSignal(cancelamento.signal) : pedido);
        if (!r?.error || tentativa || !transitorio(r)) return r;
      } catch (e) {
        if (tentativa || !transitorio(e)) throw e;
      }
      await pausa(espera);
    }
  };
  try { return await withTimeout(tentar(),prazo); }
  finally { cancelamento.abort(); }
}

export const chaveRegisto = r => JSON.stringify([String(r.user_id),String(r.manobra_id),r.realizado_em,r.posicao==null?null:Number(r.posicao)]);

// O estado pertence à sessão, não vai para o disco e nunca alimenta uma fila de reenvio.
export function controloRegistos({enviar,consultar,sessao}) {
  const ocupados = new Set(), duvidas = new Map();
  function limpar() { ocupados.clear(); duvidas.clear(); }
  async function verificar(linhas=[...duvidas.values()]) {
    const atual = sessao();
    if (!atual || !ligado() || !linhas.length) return null;
    try {
      const existentes = new Set();
      for (const dia of new Set(linhas.map(r=>r.realizado_em))) {
        if (atual!==sessao()) return null;
        const lote=linhas.filter(r=>r.realizado_em===dia);
        const dados=await consultar(dia,lote);
        for (const r of dados) existentes.add(chaveRegisto(r));
      }
      if (atual!==sessao()) return null;
      let confirmados=0;
      for (const r of linhas) {
        const chave=chaveRegisto(r);
        if (existentes.has(chave)) {
          confirmados++;
          if (duvidas.get(chave)===r) duvidas.delete(chave);
        }
      }
      return {confirmados,total:linhas.length};
    } catch { return null; }
  }
  async function guardar(linhas) {
    const atual=sessao();
    const falha = message => ({error:new Error(message),naoEnviado:true});
    if (!atual || !ligado()) return falha("Sem ligação. Nada foi enviado. Volta a confirmar quando tiveres rede.");
    const unicas=new Map(linhas.map(r=>[chaveRegisto(r),r]));
    const chaves=[...unicas.keys()];
    if (chaves.some(k=>ocupados.has(k))) return falha("Já há uma gravação em curso. Aguarda a confirmação.");
    for (const k of chaves) ocupados.add(k);
    const lote=[...unicas.values()];
    try {
      let resposta;
      try { resposta=await enviar(lote); } catch { /* Só a consulta pode confirmar o resultado. */ }
      if (atual!==sessao()) return {error:new Error("Sessão alterada.")};
      const n=resposta?.count ?? resposta?.data?.length;
      if (!resposta?.error && Number.isInteger(n) && n>=0 && n<=lote.length) {
        for (const k of chaves) duvidas.delete(k);
        return {inserted:n,ignored:linhas.length-n};
      }
      if (resposta?.error && resposta.status>=400 && resposta.status<500 && resposta.status!==408) {
        return {error:new Error("O serviço recusou o registo. Confirma os dados e o teu acesso."),recusado:true};
      }
      for (const [k,r] of unicas) duvidas.set(k,r);
      const leitura=await verificar(lote);
      if (leitura && leitura.confirmados===lote.length) return {verificado:true};
      return {error:new Error("Gravação por confirmar. Verifica os registos antes de repetir."),incerto:true};
    } finally {
      if (atual===sessao()) for (const k of chaves) ocupados.delete(k);
    }
  }
  return {guardar,verificar,limpar,pendentes:()=>duvidas.size,emCurso:()=>ocupados.size>0};
}
