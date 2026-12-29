import {ler,controloRegistos} from "./resiliencia.js";
import { criarEstado, acumular } from "./prontidao.js";
/**
 * @module api
 * Cliente Supabase com retry, timeout e paginação
 */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm";
import { state } from "./state.js";
import {
  toDateKey, localDateKey,
  withTimeout, FETCH_PAGE
} from "./utils.js";


// Sem configuração válida não se inicia a autenticação nem se tenta outro projeto.
const SUPABASE_URL = window.SB_URL;
const SUPABASE_ANON_KEY = window.SB_KEY;
if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(SUPABASE_URL) ||
    !/^sb_publishable_[a-zA-Z0-9_-]{20,}$/.test(SUPABASE_ANON_KEY)) {
  const box = document.getElementById("am");
  box.className = "msg e";
  box.textContent = "Configuração indisponível. Volta a carregar a aplicação.";
  document.querySelectorAll("#lf input,#lf button").forEach(el => { el.disabled = true; });
  throw new Error("Configuração CID inválida.");
}

export const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/** Fetch paginado genérico */
export const fetchAllPages = async (makeQuery, pageSize = FETCH_PAGE) => {
  let from = 0;
  let all = [];

  while (true) {
    const result = await ler(()=>makeQuery(from,from + pageSize - 1),30000);

    if (result.error) return { error: result.error };

    const rows = result.data || [];
    all = all.concat(rows);

    if (!rows.length) {
      if (result.count != null && result.count !== all.length) throw new Error("Leitura incompleta.");
      break;
    }
    from += rows.length;
    if (result.count != null && from === result.count) break;
  }

  return { data: all };
};

/** Carregar turnos para o signup */
export const loadTurnos = async () => {
  const { data, error } = await ler(()=>db.from("turnos").select("id,nome").order("id"));

  if (error) throw error;
  return data || [];
};

export const registos = controloRegistos({
  sessao:()=>state.user,
  enviar: linhas => withTimeout(Promise.resolve(db.from("registos").upsert(linhas, {
    onConflict:"user_id,manobra_id,realizado_em,posicao",ignoreDuplicates:true,count:"exact"
  }).select("id"))),
  consultar: async (dia,lote) => {
    const ids=[...new Set(lote.map(r=>r.user_id))], encontrados=[];
    for (let i=0; i<ids.length; i+=25) {
      const {data,error}=await fetchAllPages((lo,hi)=>db.from("registos")
        .select("user_id,manobra_id,realizado_em,posicao",{count:"exact"})
        .eq("realizado_em",dia).in("user_id",ids.slice(i,i+25)).order("id").range(lo,hi));
      if (error) throw error;
      encontrados.push(...data);
    }
    return encontrados;
  }
});

export const insertRecords = async rows => {
  const hoje = localDateKey();
  const validas = rows.map(r=>({...r,criado_por:state.user?.id,realizado_em:toDateKey(r.realizado_em),posicao:r.posicao??null}));
  if (!validas.length || validas.some(r=>!r.user_id || r.manobra_id==null || r.manobra_id==="" ||
    !r.realizado_em || r.realizado_em>hoje)) {
    return {error:new Error("Revê a data e os elementos selecionados. Nada foi enviado."),naoEnviado:true};
  }
  return registos.guardar(validas);
};

/** Carregar manobras ativas */
export const loadMoves = async (force = false) => {
  const { isSpecialMove } = await import("./utils.js");

  if (!force && !state.movesDirty && state.moves.length) return state.moves;
  if (state.promises.moves && !force) return state.promises.moves;

  const session=state.user;
  const pending = (async () => {
    const { data, error } = await fetchAllPages((from, to) =>
      db.from("manobras")
        .select("id,nome,ativo,especial", { count: "exact" })
        .eq("ativo", true)
        .order("nome").order("id")
        .range(from, to)
    );

    if (error) throw error;

    if (state.user!==session || state.promises.moves!==pending) throw new Error("Leitura substituída.");
    state.moves = data || [];
    state.movesDirty = false;

    /**
     * Preferimos a flag especial, mas mantemos fallback pelo nome
     * para compatibilidade com a app atual.
     */
    state.specialMove =
      state.moves.find(m => m.especial === true) ||
      state.moves.find(isSpecialMove) ||
      null;


    return state.moves;
  })();

  state.promises.moves=pending;
  try { return await pending; }
  finally { if (state.promises.moves===pending) state.promises.moves=null; }
};

/** Turno visível para a sessão atual (null = vê tudo) */
export const visibleTurnoId = () => {
  if (state.profile?.role === "chefe_cordas") return null;
  if (!state.profile?.turno_id) throw new Error("Turno indisponível.");
  return state.profile.turno_id;
};

/** Carregar operacionais visíveis para a sessão atual */
export const loadPeople = async (force = false) => {
  if (!force && !state.peopleDirty && state.people.length) return state.people;
  if (state.promises.people && !force) return state.promises.people;
  const pending = (async () => {
    const session = state.user;
    const { data, error } = visibleTurnoId() != null
      ? await ler(()=>db.rpc("cid_equipa"))
      : await fetchAllPages((from, to) =>
      db.from("profiles")
        .select("id,nome,numero_operacional,role,ativo,so_teleferico,turno_id,curso_ra,curso_ru,curso_rt,tele_posicao,email,quartel,turno_origem,veio_cid,gestor,criada_em", { count: "exact" })
        .order("numero_operacional").order("id")
        .range(from, to)
    );
    if (error) throw error;
    if (session !== state.user || state.promises.people!==pending || !Array.isArray(data)) throw new Error("Equipa indisponível.");
    let people = data.sort((a, b) =>
      Number(a.numero_operacional || 0) - Number(b.numero_operacional || 0)
    );
    const t = visibleTurnoId();
    if (t != null) {
      people = people.filter(p =>
        (p.turno_id === t || p.id === state.user?.id) && p.role !== "chefe_cordas"
      );
    }
    if (!people.some(p => p.id === session.id)) throw new Error("Acesso alterado. Volta a entrar.");
    state.people = people;
    state.specialAssignments = new Set(people.filter(p => p.ativo && (p.tem_rt || p.curso_rt)).map(p => String(p.id)));
    state.peopleDirty = false;
    return state.people;
  })();
  state.promises.people=pending;
  try { return await pending; } finally { if (state.promises.people===pending) state.promises.people = null; }
};

/** Criar conta de cordas (password aleatória + link de primeiro acesso) */
export const sendFirstAccessLink = async (email) => {
  if (!email) return { error: new Error("Este perfil não tem e-mail.") };
  try {
    return await db.auth.resetPasswordForEmail(email, { redirectTo: new URL(".", window.location.href).href });
  } catch {
    return { error: new Error("Não foi possível confirmar o envio do link.") };
  }
};

export const signupCordas = async ({ email }) => {
  const tmp = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "tmp-cordas-transfer" }
  });
  const rand = crypto.randomUUID();
  const { data, error } = await tmp.auth.signUp({ email, password: rand });
  if (error && !/already registered/i.test(error.message)) return { error };
  if (data?.session) await tmp.auth.signOut({ scope: "local" });
  return { error: null };
};

export const signupOperacional = async ({ numero, email, turno, externo = false, quartel = null, turnoOrigem = null, sendLink = true }) => {
  const tmp = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "tmp-cordas-signup" }
  });
  const rand = crypto.randomUUID();
  const { data, error } = await tmp.auth.signUp({
    email,
    password: rand,
    options: { data: externo ? { numero_operacional: numero, role: "externo" } : { numero_operacional: numero, turno_id: turno } }
  });
  if (error) return { error };
  if (!data?.user?.id) return { error: new Error("Conta por confirmar. Revê os dados antes de repetir.") };
  if (data.session) await tmp.auth.signOut({ scope: "local" });
  const { error: e2 } = await db.from("profiles").insert(
    externo
      ? { id: data.user.id, numero_operacional: numero, email, role: "externo", quartel: quartel || null, turno_origem: turnoOrigem || null, turno_id: null, ativo: true }
      : { id: data.user.id, numero_operacional: numero, email, role: "operacional", turno_id: turno, ativo: true }
  ).select("id").single();
  if (e2) return { error: new Error("Não foi possível confirmar o perfil. Confere o e-mail e as contas existentes antes de repetir.") };
  if (sendLink) {
    const { error: linkError } = await sendFirstAccessLink(email);
    if (linkError) return { error: new Error("Perfil criado. O envio falhou. Abre a ficha e usa Reenviar link."), created: true };
  }
  return { error: null };
};

export const loadExternos = async () => [];

export const loadSpecialAssignments = async (force = false) => {
  await loadPeople(force);
  return state.specialAssignments;
};

// Os últimos registos e posições vêm da mesma consulta autorizada no servidor.
export const loadLatestAll = async (force = false) => {
  if (!force && state.allLoaded && !state.allDirty) return state.latestAll;
  if (state.promises.all && !force) return state.promises.all;
  const session = state.user;
  const pending = (async () => {
    const { data, error } = await ler(()=>db.rpc("cid_estado"));
    if (error || !Array.isArray(data) || state.user !== session) throw error || new Error("Estado indisponível.");
    const leitura = criarEstado(), ref = localDateKey();
    for (const r of data) acumular(leitura, r, ref);
    const { latestAll: map, telePosData: pos } = leitura;
    if (state.promises.all === pending) {
      state.latestAll = map;
      state.telePosData = pos;
      state.allLoaded = true;
      state.allDirty = false;
    }
    return map;
  })();
  state.promises.all = pending;
  try { return await pending; }
  finally { if (state.promises.all === pending) state.promises.all = null; }
};

/** Dados do utilizador atual */
export const loadMyData = async (force = false) => {
  if (!state.user) return [];

  if (!force && state.myLoaded && !state.myDirty) return state.myRows;
  if (state.promises.my && !force) return state.promises.my;

  const pending = (async () => {
    const session = state.user;
    const { data, error } = await fetchAllPages((from, to) =>
      db.from("registos")
        .select("id,realizado_em,manobra_id,posicao,manobras(nome)", { count: "exact" })
        .eq("user_id", session.id)
        .order("realizado_em", { ascending: false }).order("id", { ascending: false })
        .range(from, to)
    );

    if (error) throw error;

    if (session !== state.user || state.promises.my!==pending) throw new Error("Leitura substituída.");
    state.myRows = data || [];

    const map = new Map();

    state.myRows.forEach(r => {
      const k = toDateKey(r.realizado_em);
      if (!k) return;

      const key = String(r.manobra_id);
      const old = map.get(key);

      if (!old || k > old) map.set(key, k);
    });

    state.latestMine = map;
    state.myLoaded = true;
    state.myDirty = false;

    return state.myRows;
  })();

  state.promises.my=pending;
  try { return await pending; }
  finally { if (state.promises.my===pending) state.promises.my=null; }
};

// A criação de perfis é reservada à chefia. Nunca criar um perfil no início de sessão.
export const loadProfile = async (user) => {
  const { data, error } = await ler(()=>db.from("profiles").select("*").eq("id", user.id).maybeSingle());
  if (error) throw error;
  return data;
};

export const convite = async (p_acao, p_email = null, p_nome = null) => {
  const { data, error } = await withTimeout(db.rpc("cid_convite", { p_acao, p_email, p_nome }));
  if (error) throw error;
  return data || {};
};
