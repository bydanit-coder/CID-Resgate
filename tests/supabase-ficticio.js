const params = new URLSearchParams(location.search),
  role = params.get("r") || "operacional",
  user = { id: "login1", email: "teste@example.invalid" };
const turnos = [1, 2, 3, 4].map((id) => ({ id, nome: "T" + id })),
  manobras = [
    { id: 1, nome: "Progressão em corda", ativo: true },
    { id: 2, nome: "Resgate em Teleférico", ativo: true, especial: true },
  ];
const profiles = [1, 2, 3, 4, 5].map((i) => ({
  id: "u" + i, auth_id: "login" + i, matricula: 8100 + i,
  numero_operacional: String(9100 + i),
  turno_id: Math.max(i - 1, 1),
  ativo: true,
  curso_ru: "2022-12-29",
  curso_rt: i <= 2 ? "2023-02-02" : null,
  role: "operacional",
  email: "exemplo" + i + "@example.invalid",
}));
if (role === "chefe_cordas") {
  profiles.push({ id: "c", auth_id:"c", email: "teste@example.invalid", nome: "Chefia Teste", ativo: true, role });
  user.id = "c";
} else if (role === "gestor") profiles[0].gestor = true;
else if (role === "inativo") profiles[0].ativo = false;
else profiles[0].role = role;
const registos = [
  { id: 1, user_id: "u1", manobra_id: 2, realizado_em: "2026-12-28", posicao: 1 },
  { id: 2, user_id: "u1", manobra_id: 1, realizado_em: "2026-12-28", posicao: null },
  { id: 3, user_id: "u2", manobra_id: 1, realizado_em: "2026-12-28", posicao: null },
];
const cursos_historico = [
  { id: 1, user_id: "u1", data: "2022-12-29", tipo: "ru" },
  { id: 2, user_id: "u1", data: "2023-02-02", tipo: "rt" },
];
window.tables = {
  profiles,
  registos,
  turnos,
  manobras,
  cursos_historico,
  auditoria: [],
  operacional_manobra: [],
  teleferico_externos: [],
};
window.calls = [];
window.escritas = 0;
window.perderResposta = false;
window.cacheLimit = 1000;
window.failed = "";
function table(t) {
  let cond = [],
    lo = 0,
    hi = 1e9,
    one = false,
    cols = "",
    sorts = [],
    up = null,
    ins = null, edicao = null, apagar = false, reativar = false;
  const q = {
    select(c) {
      cols = c;
      return q;
    },
    eq(k, v) {
      cond.push((r) => r[k] == v);
      return q;
    },
    gte(k, v) {
      cond.push((r) => r[k] >= v);
      return q;
    },
    lt(k, v) {
      cond.push((r) => r[k] < v);
      return q;
    },
    lte(k, v) {
      cond.push((r) => r[k] <= v);
      return q;
    },
    in(k, a) {
      cond.push((r) => a.includes(r[k]));
      return q;
    },
    not(k) {
      cond.push((r) => r[k] != null);
      return q;
    },
    order(k, o) {
      sorts.push([k, o?.ascending === false ? -1 : 1]);
      return q;
    },
    range(a, b) {
      lo = a;
      hi = b + 1;
      return q;
    },
    limit(n) {
      hi = n;
      return q;
    },
    single() { one=true; return q; },
    update(valores) {
      if (t==="profiles" && ("equipa_cordas" in valores || "cordas_definido" in valores)) throw Error("Decisão fora da ação do turno");
      if (t==="profiles" && ("qualificacoes" in valores || "turno_id" in valores) && !("ativo" in valores)) {
        if(role!=="chefe_cordas"||valores.auth_id||valores.email) throw Error("Ficha inesperada");
        reativar=valores;return q;
      }
      if (t==="manobras" || t==="cursos_historico") { edicao=valores;return q; }
      if (t!=="profiles" || valores.ativo!==true || valores.matricula || valores.email || valores.auth_id) throw Error("Alteração inesperada");
      reativar=valores;
      return q;
    },
    maybeSingle() {
      one = true;
      return q;
    },
    upsert(a) {
      up = a;
      return q;
    },
    delete() {
      if (t!=="registos") throw Error("Tabela inesperada");
      apagar=true;
      return q;
    },
    insert(a) {
      ins = a;
      return q;
    },
    then(resolve, reject) {
      window.calls.push([t, cols, lo, hi]);
      if (t==="registos" && up) window.escritas++;
      let rows = window.tables[t] || [];
      if (t === window.failed || (window.failed === "tele" && cols === "user_id,posicao,realizado_em"))
        return resolve({ data: null, error: { message: "Interrupção simulada" } });
      if (t === "v_ultimo_registo" && !window.tables[t]) {
        let group = new Map();
        window.tables.registos.forEach((r) => {
          let k = r.user_id + "_" + r.manobra_id;
          if ((group.get(k)?.realizado_em || "") < r.realizado_em) group.set(k, r);
        });
        rows = [...group.values()];
      }
      if (ins && t==="manobras") {
        if (!one||role!=="chefe_cordas"||Object.keys(ins).join()!=="nome") throw Error("Criação inesperada");
        const id=1+Math.max(0,...rows.map(x=>Number(x.id)));
        rows.push({id,...ins,ativo:true,especial:false});
        window.escritas++;
        return resolve({data:{id},error:null});
      }
      if (ins && t==="profiles") {
        if (role!=="chefe_cordas" || !ins.matricula || ins.id || ins.auth_id || ins.email) throw Error("Ficha inválida");
        const id="f"+ins.matricula;
        if ("equipa_cordas" in ins || "cordas_definido" in ins) throw Error("Decisão na nova ficha");
        rows.push({...ins,id,auth_id:null,email:null,versao_efetivo:1,cordas_definido:false,equipa_cordas:false,equipa_rt:ins.role!=="externo"&&ins.qualificacoes.includes("rt")});
        return resolve({data:{id},error:null});
      }
      if (up || ins) {
        const arr = up || ins;
        let result = [];
        for (const r of Array.isArray(arr) ? arr : [arr]) {
          if (
            t === "registos" &&
            !rows.some((x) =>
              ["user_id", "manobra_id", "realizado_em", "posicao"].every((k) => x[k] === r[k]),
            )
          ) {
            let m = { ...r, id: rows.length + 1 };
            rows.push(m);
            result.push(m);
          }
        }
        // O servidor já gravou. Perde-se apenas a resposta ao pedido.
        if (t==="registos" && up && window.perderResposta) {
          if (window.perderResposta==="sem-leitura") window.failed="registos";
          window.perderResposta=false;
          return resolve({status:0,error:{message:"Ligação perdida"}});
        }
        return resolve({ data: result, error: null });
      }
      rows = rows.filter((x) => cond.every((f) => f(x)));
      for (const [k, d] of sorts.reverse()) rows.sort((a, b) => (a[k] < b[k] ? -d : a[k] > b[k] ? d : 0));
      const count = rows.length;
      if (t==="cursos_historico" && edicao) {
        if(role!=="chefe_cordas"||!one||cond.length<3||count!==1) throw Error("Correção inválida");
        Object.assign(rows[0],edicao);
        profiles.find(p=>p.id===rows[0].user_id)["curso_"+rows[0].tipo]=edicao.data;
        window.escritas++;
        return resolve({data:{id:rows[0].id},error:null});
      }
      if (edicao) {
        if (role!=="chefe_cordas"||!one||cond.length<4||rows[0]?.especial) throw Error("Edição inesperada");
        if (count!==1) return resolve({error:{message:"Conflito"}});
        Object.assign(rows[0],edicao);
        window.escritas++;
        return resolve({data:{id:rows[0].id},error:null});
      }
      if (reativar) {
        if (!one||!cond.length||count!==1||role!=="chefe_cordas") throw Error("Reativação inválida");
        window.escritas++;
        if("turno_id" in reativar && rows[0].turno_id!==reativar.turno_id) Object.assign(rows[0],{equipa_cordas:false,cordas_definido:false});
        Object.assign(rows[0],reativar,{versao_efetivo:(rows[0].versao_efetivo||0)+1});
        if(rows[0].role!=="externo"&&rows[0].qualificacoes?.includes("rt")) rows[0].equipa_rt=true;
        return resolve({data:{id:rows[0].id},error:null});
      }
      if (apagar) {
        if (!cond.length) throw Error("Falta a seleção de teste");
        window.escritas++;
        window.tables[t]=window.tables[t].filter(r=>!rows.includes(r));
        return resolve({ data:one?rows[0]:null, count, error:null });
      }
      rows = rows
        .slice(lo, Math.min(hi, lo + window.cacheLimit))
        .map((r) => ({
          ...r,
          manobras: cols?.includes("manobras(") ? manobras.find((x) => x.id === r.manobra_id) : undefined,
        }));
      return resolve({ data: one ? rows[0] || null : rows, count, error: null });
    },
  };
  return q;
}

window.pending = {};
async function rpc(name, args = {}) {
  calls.push([name, args.p_acao]);
  if (name==="cid_processo") {
    const p=profiles.find(r=>r.id===args.p_uid);
    if(!p||role!=="chefe_cordas"||args.p_versao!==p.versao_efetivo || !p.acompanhamento.includes(args.p_tipo))
       return {error:{message:"Conflito"}};
    p.processos={...p.processos,[args.p_tipo]:{estado:args.p_estado,prevista:args.p_prevista}};
    p.versao_efetivo++;
    return {error:null};
  }
  if (name==="cid_acesso") {
    const p=profiles.find(x=>x.id===args.p_ficha);
    if (!p || role!=="chefe_cordas" || p.auth_id!==args.p_anterior) throw Error("Acesso inválido");
    p.email=args.p_email;
    p.auth_id=p.email ? "conta-"+p.email.split("@")[0] : null;
    return {error:null};
  }
  if (name === window.failed) return { error: { message: "Falha simulada." } };
  if (name==="cid_relatorio") {
    if(role!=="chefe_cordas" || window.failed==="registos")return {error:{message:"Falha simulada."}};
    const {p_inicio:inicio,p_turno:turno,p_anual:anual,p_versao:v,p_nota:nota}=args;
    const hoje="2026-12-28";
    const eventos=[];
    for(const tabela of ["profiles","manobras","turnos"]){
      for(const row of tables[tabela]){
        const chain=tables.auditoria.filter(x=>x.tabela===tabela&&x.registo_id===String(row.id));
        if(chain[0]?.operacao!=="INSERT")eventos.push(["2024-01-01",tabela,row.id,chain[0]?.dados_antigos||row]);
        for(const z of chain)eventos.push([z.criado_em.slice(0,10),tabela,row.id,z.dados_novos||null]);
      }
    }
    const fim=new Date(Date.UTC(+inicio.slice(0,4),anual?12:+inicio.slice(5,7),0)).toISOString().slice(0,10);
    const fonte={inicio,fim:fim<hoje?fim:hoje,anual,turno,modelo:1,desde:"2024-01-01",eventos,meses:[],
      registos:tables.registos.map(r=>[r.user_id,r.manobra_id,r.realizado_em,r.posicao,r.criado_em?.slice(0,10)]),
      cursos:tables.cursos_historico.map(r=>[r.user_id,r.tipo,r.data])};
    const lista=(window.arquivoRP??={})[[inicio,anual,turno]]??=[];
    if(nota)lista.push(structuredClone({fonte,nota}));
    const versao=v<0||nota?lista.length:v;
    return {data:{fonte,nota:lista.at(-1)?.nota,...lista[versao-1],versao,hoje,data:hoje,total:lista.length,base:"ensaio"}};
  }
  if (name==="cid_curso") {
    const {p_uid:uid,p_tipo:tipo,p_del:apagar,p_data:data,p_nota:nota}=args;
    const p=profiles.find(r=>r.id===uid);
    if(!p||role!=="chefe_cordas"||!["ru","ra","rt"].includes(tipo)) throw Error("Curso inválido");
    const lista=tables.cursos_historico;
    const ultimo=()=>lista.filter(h=>h.user_id===uid&&h.tipo===tipo).sort((a,b)=>b.data.localeCompare(a.data))[0];
    if(apagar) lista.splice(lista.indexOf(ultimo()),1);
    else lista.push({id:Math.max(0,...lista.map(x=>x.id))+1,user_id:uid,tipo,data,nota});
    p["curso_"+tipo]=ultimo()?.data||null;
    window.escritas++;
    return {error:null};
  }
  if (name === "cid_convite") {
    if (args.p_acao === "preparar")
      window.pending = { email: args.p_email, nome: args.p_nome, aceite: false };
    if (args.p_acao === "cancelar") window.pending = {};
    return { data: window.pending };
  }
  if(name==="cid_decidir_cordas"){
    const p=profiles.find(r=>r.id===args.p_uid);
    if(role!=="chefe_turno"||!p?.ativo||p.turno_id!==1||p.versao_efetivo!==args.p_versao||typeof args.p_incluir!=="boolean") return {error:{message:"Atualiza a ficha"}};
    Object.assign(p,{cordas_definido:true,equipa_cordas:args.p_incluir,versao_efetivo:args.p_versao+1});
    window.escritas++;
    return {error:null};
  }
  if (name === "cid_gerir") {
    const p=profiles.find(r=>r.id===args.p_uid);
    if (role!=="chefe_turno" || !p || p.role!=="operacional" || p.turno_id!==1 || p.auth_id===user.id)
      return {error:{message:"Sem permissão."}};
    if (args.p_acao==="gestor") p.gestor=args.p_valor;
    else if (args.p_acao==="ativo" && !args.p_valor) p.ativo=false;
    else throw Error("Operação inesperada");
    window.escritas++;
    return {error:null};
  }
  if (name === "cid_equipa")
    return {
      data: profiles
        .filter((p) => p.turno_id === 1 && p.ativo)
        .map(({ curso_rt, email, curso_ru, curso_ra, auth_id, matricula, ...p }) => ({ ...p, tem_rt: !!curso_rt,
          ...(["chefe_turno","gestor"].includes(role)?{tem_curso_cordas:p.tem_curso_cordas??(p.qualificacoes?.some(t=>["ru","ra"].includes(t))??!!(curso_ru||curso_ra))}:{}) })),
    };
  if (name === "cid_estado") return { data: tables.registos };
  if (name === "cid_backup")
    return {
      data: {
        ...tables,
        meta: {
          versao: 2,
          gerado_em: "2026-12-28",
          contagens: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])),
        },
      },
    };
  throw Error("RPC desconhecida " + name);
}
export function createClient() {
  return {
    from: table,
    rpc,
    auth: {
      getSession: async () => ({ data: { session: role === "login" ? null : { user } } }),
      getUser: async () => ({ data: { user } }),
      onAuthStateChange() {},
      signOut: async () => ({ error: null }),
      signInWithPassword: async () => ({ data: { user }, error: null }),
      resetPasswordForEmail: async () => ({ error: { message: "Simulado" } }),
      signUp: async () => { calls.push(["signUp"]); return { data: { user: { id: "fake" } } }; },
    },
  };
}
