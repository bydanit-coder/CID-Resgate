import {state,invalidatePeople} from "./state.js";
import {db,fetchAllPages} from "./api.js";
import {escape,formatDate as data,withTimeout} from "./utils.js";
import {civil,hoje,limitesCurso,validadeCurso} from "./datas.js";
import {possui,origem,turnoDe,tipos} from "./efetivo.js";

const $=id=>document.getElementById(id);
const dois=s=>s.padStart(2,"0");
const campoData=([dia,mes,ano])=>dia&&mes&&ano.length===4?`${ano}-${dois(mes)}-${dois(dia)}`:"";
const texto=(id,valor,tom="")=>{
  $(id).textContent=valor;
  $(id).dataset.tom=tom;
};

function verificar(valor,limites) {
  if(!civil(valor)) return "Indica uma data válida com dia, mês e ano.";
  if(valor>hoje()) return "A data de realização não pode ser futura.";
  if(valor>limites.max) return "O RU inicial tem de ser realizado até "+data(limites.max)+".";
  if(limites.min && valor<limites.min) return "Escolhe uma data a partir de "+data(limites.min)+".";
  return "";
}

function prazo(fim){
  const dias=(Date.parse(fim)-Date.parse(hoje()))/86400000;
  if(dias<0) return ["Caducado","erro"];
  if(dias===0) return ["Válido até hoje","aviso"];
  if(dias===1) return ["Termina amanhã","aviso"];
  if(dias<=90) return ["Termina em "+dias+" dias","aviso"];
  return ["Válido","ok"];
}

function entradaData() {
  const partes=["cursoDia","cursoMes","cursoAno"].map($),nativo=$("cursoHistNovo");
  const ler=()=>campoData(partes.map(c=>c.value));
  let limites,ajuda,dispensa;
  function validar(exigir=false) {
    const valor=ler();
    const erro=valor||exigir?verificar(valor,limites):"";
    nativo.value=civil(valor)?valor:"";
    nativo.closest(".ch-entrada").setAttribute("aria-invalid",String(!!erro));
    texto("cursoErro",erro);
    if(valor&&!erro&&!dispensa){
      const {fim}=validadeCurso(valor);
      const anterior=fim<hoje();
      texto("cursoPrevisao",(anterior?"Já caducado. Último dia de validade · ":"Válido até ")+data(fim),prazo(fim)[1]);
    } else texto("cursoPrevisao",erro?"":ajuda);
    if(exigir&&erro) (partes.find(c=>!c.value)||partes[0]).focus();
    return !erro;
  }
  function preencher(valor) {
    const campos=valor?valor.split("-").reverse():[];
    partes.forEach((c,i)=>c.value=campos[i]||"");
    validar();
  }
  function configurar(lim,valor,dica,dispensado) {
    limites=lim;ajuda=dica;dispensa=dispensado;
    nativo.min=lim.min||"";nativo.max=lim.max;
    $("cursoHoje").hidden=lim.max<hoje()||lim.min>hoje();
    preencher(valor);
  }
  partes.forEach((c,i)=>{
    const avancar=()=>{
      if(i===2) return;
      partes[i+1].focus();partes[i+1].select();
    };
    c.onfocus=()=>c.select();
    c.oninput=ev=>{
      c.value=c.value.replace(/\D/g,"").slice(0,c.maxLength);
      validar();
      if(c.value.length===c.maxLength&&!ev.inputType?.startsWith("delete")) avancar();
    };
    c.onblur=()=>{
      if(i!==2 && c.value.length===1){c.value=dois(c.value);validar();}
    };
    c.onkeydown=ev=>{
      if(ev.key==="Backspace"&&!c.value&&i>0){
        ev.preventDefault();partes[i-1].focus();partes[i-1].select();
      }
      if(i!==2 && ["/",".","-"].includes(ev.key)){ev.preventDefault();avancar();}
    };
    c.onpaste=ev=>{
      const s=ev.clipboardData?.getData("text").trim()||"";
      const pt=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)||s.match(/^(\d{2})(\d{2})(\d{4})$/);
      if(!pt&&!/^\d{4}-\d{2}-\d{2}$/.test(s)) return;
      ev.preventDefault();preencher(pt?campoData(pt.slice(1)):s);
    };
  });
  nativo.oninput=nativo.onchange=()=>preencher(nativo.value);
  nativo.onkeydown=ev=>{
    if((ev.key===" "||ev.key==="Enter")&&nativo.showPicker) {
      ev.preventDefault();nativo.showPicker();
    }
  };
  $("cursoHoje").onclick=()=>preencher(hoje());
  return {ler,configurar,validar};
}

async function consultar(uid) {
  const {data:registos,error}=await fetchAllPages((lo,hi)=>db.from("cursos_historico")
    .select("id,tipo,data,nota,criado_em",{count:"exact"}).eq("user_id",uid)
    .order("data",{ascending:false}).order("id",{ascending:false}).range(lo,hi));
  if(error) throw error;
  return registos;
}

function historico(s) {
  const {hist,dispensa}=s,ativo=hist[0];
  $("cursoHistAtivo").hidden=$("cursoPassado").hidden=!ativo;
  $("cursoPassado").open=false;
  $("cursoHistList").replaceChildren();
  if(!ativo) return;
  const {fim}=validadeCurso(ativo.data);
  const renovacao=(h,i)=>i<hist.length-1||h.nota==="Revalidação";
  const [selo,tom]=dispensa?["Dispensado por RA",""]:fim?prazo(fim):["A confirmar","aviso"];
  texto("cursoSelo",selo,tom);
  texto("cursoUltimo",renovacao(ativo,0)?"Revalidação":"Curso inicial");
  texto("cursoHistAtivoData",data(ativo.data));
  $("cursoHistAtivoEstado").hidden=dispensa||!fim;
  $("cursoHistAtivoEstado").querySelector("span").textContent=fim<hoje()?"Último dia válido":"Válido até";
  texto("cursoFim",fim?data(fim):"");
  texto("cursoContagem",String(hist.length));
  $("cursoHistList").innerHTML=hist.map((h,i)=>{
    const categoria=renovacao(h,i)?"Revalidação":"Curso inicial";
    const nota=h.nota && h.nota!==categoria ? `<small>${escape(h.nota)}</small>` : "";
    return `<li><time datetime="${escape(h.data)}">${data(h.data)}</time><span>${categoria}${i===0?" · Atual":""}</span>${nota}</li>`;
  }).join("");
}

function apresentar(s,entrada) {
  const {p,tipo,editar,hist,concluir,dispensa}=s;
  const atual=hist[0]?.data;
  const limites=limitesCurso(s.todos,tipo,editar?"edit":"add");
  const semIntervalo=limites.min&&limites.min>limites.max;
  const proc=p.processos?.[tipo];
  let nota="",ajuda="";
  if(editar){
    ajuda="Corrige o último registo sem criar uma revalidação.";
  }else if(dispensa){
    nota=atual?"Com RA, o RU não precisa de revalidação.":"Com RA, o RU não precisa de revalidação. Podes registar a data do curso inicial.";
  }else if(semIntervalo){
    nota="O registo mais recente é de hoje. Podes corrigir a data.";
  }else if(!atual && p["curso_"+tipo]){
    nota="Há uma data na ficha sem histórico associado. Confirma a data do curso inicial.";
  }else if(proc?.estado==="agendado" && proc.prevista){
    nota="Agendado para "+data(proc.prevista)+". Regista a data em que o curso foi realizado.";
  }
  if(!editar && !atual && !concluir && !nota){
    if(tipo==="ra"&&!possui(p,"ra")) ajuda="O RA substitui o RU nas revalidações.";
    else if(!possui(p,tipo)) ajuda="O curso fica na ficha sem alterar as equipas.";
    else ajuda="A data permite calcular a validade do curso.";
  }
  if(!editar && !atual && limites.max<hoje()) ajuda="Indica uma data até "+data(limites.max)+".";
  if(!editar && limites.min&&!semIntervalo) ajuda="A partir de "+data(limites.min)+".";
  $("cursoNota").hidden=!nota;
  texto("cursoNota",nota);
  $("cursoHistEdit").hidden=editar;
  $("cursoHistDel").hidden=$("cursoCancelar").hidden=!editar;
  $("cursoPassado").hidden=editar||!atual;
  $("cursoForm").hidden=!editar && (semIntervalo || !!(dispensa&&atual));
  texto("cursoHistMsg","");
  texto("cursoHistAddLabel",editar?"Corrigir data":concluir?"Data de realização":atual?"Data da revalidação":"Data do curso inicial");
  $("cursoHistAdd").querySelector("span").textContent=editar?"Guardar data":concluir?"Concluir revalidação":atual?"Registar revalidação":"Registar curso";
  entrada.configurar(limites,editar?atual:s.rascunho,ajuda,dispensa);
}


// O diálogo é partilhado pela ficha, pela visão geral e pela lista de revalidações.
export function criarModalCursos({confirmar,confirmarEliminacao,atualizar,overflow}) {
  const modal=$("cursoHistModal"),entrada=entradaData();
  const corpo=modal.querySelector(".ch-corpo");
  let aberto=null;
  const autorizado=s=>s && aberto===s && state.user===s.user && state.profile?.role==="chefe_cordas";
  const ficha=uid=>state.people.find(p=>String(p.id)===String(uid));
  const foco=el=>el?.focus({preventScroll:true});
  function ocultar(){
    if(modal.open) modal.close();
    modal.classList.add("hide");
    overflow();
  }
  function fechar(devolver=true){
    const s=aberto;
    if(!s) return;
    aberto=null;ocultar();
    $("cursoForm").inert=false;
    $("cursoHistDel").disabled=$("cursoHistEdit").disabled=false;
    modal.removeAttribute("aria-busy");
    for(const id of ["cursoPessoa","cursoHistList","cursoNota","cursoHistMsg","cursoHistAtivoData","cursoFim","cursoErro","cursoPrevisao"])
      texto(id,"");
    $("cursoForm").reset();
    if(!devolver) return;
    if(s.origem?.isConnected && s.origem.getClientRects().length) foco(s.origem);
    else if(state.fichaUser===s.uid) foco(document.querySelector('.curso-btn[data-c="curso_'+s.tipo+'"]'));
    else foco(document.querySelector('#efBuscaCurso,#ovBack'));
  }
  function mostrar(){
    modal.classList.remove("hide");
    if(!modal.open) modal.showModal();
    overflow();
  }
  function espera(msg,erro=false) {
    for(const id of ["cursoHistAtivo","cursoPassado","cursoNota","cursoForm","cursoHistDel"]) $(id).hidden=true;
    texto("cursoHistMsg","");
    texto("cursoCarregar",msg,erro?"erro":"");
    $("cursoCarregar").hidden=false;
    $("cursoRepetir").hidden=!erro;
    corpo.scrollTop=0;
  }
  function preencher(s,registos,mensagem="",tom="ok"){
    s.p=ficha(s.uid);
    if(!s.p) return fechar();
    s.todos=registos;
    s.hist=registos.filter(h=>h.tipo===s.tipo);
    s.dispensa=s.tipo==="ru" && possui(s.p,"ra");
    s.editar=false;s.rascunho="";
    $("cursoCarregar").hidden=$("cursoRepetir").hidden=true;
    historico(s);apresentar(s,entrada);
    if(mensagem) texto("cursoHistMsg",mensagem,tom);
    corpo.scrollTop=0;
  }
  async function carregar(s,refrescar=false) {
    espera("A consultar o histórico…");
    try {
      if(refrescar){invalidatePeople();await atualizar();}
      if(!autorizado(s)) return;
      const registos=await consultar(s.uid);
      if(autorizado(s)) preencher(s,registos);
    } catch {
      if(autorizado(s)) espera("Não foi possível consultar os registos deste curso.",true);
    }
  }
  async function abrir(uid,key,concluir=false){
    const p=ficha(uid),tipo=key.replace(/^curso_/,"");
    if(!state.user||state.profile?.role!=="chefe_cordas"||!p||!tipos.includes(tipo)||aberto?.ocupado) return;
    const s=aberto={uid,tipo,user:state.user,p,concluir,origem:document.activeElement};
    texto("cursoHistTitle","Curso "+tipo.toUpperCase());
    texto("cursoPessoa",["N.º "+p.numero_operacional,p.nome||origem(p),turnoDe(p)].filter(Boolean).join(" · "));
    mostrar();await carregar(s);
  }

  function editar(ativo){
    const s=aberto;
    if(!autorizado(s)||s.ocupado||!s.hist?.length) return;
    if(ativo) s.rascunho=entrada.ler();
    s.editar=ativo;
    apresentar(s,entrada);
    foco(ativo?$("cursoDia"):$("cursoHistEdit"));
  }
  function operacao(s,apagar) {
    const {uid,tipo,hist}=s;
    const atual=hist[0],curso=tipo.toUpperCase(),valor=entrada.ler();
    const anterior=hist[1];
    if(apagar) {
      if(!atual||!s.editar) return;
      return {
        titulo:"Eliminar data de "+curso,
        descricao:"Eliminar o registo de "+data(atual.data)+"? "+(anterior
          ?data(anterior.data)+" volta a ser a data ativa."
          :"O curso fica sem data. A qualificação e as equipas mantêm-se."),
        acao:"Eliminar",sucesso:anterior?"Data eliminada. Registo anterior reposto.":"Data eliminada. A qualificação mantém-se.",
        gravar:()=>db.rpc("cid_curso",{p_uid:uid,p_tipo:tipo,p_del:true})
      };
    }
    if(!entrada.validar(true)) return;
    if(s.editar){
      if(atual.data===valor) {texto("cursoErro","A data indicada já está registada.");return;}
      return {
        titulo:"Corrigir data de "+curso,descricao:"Alterar "+data(atual.data)+" para "+data(valor)+"?",
        acao:"Guardar",sucesso:"Data corrigida.",
        gravar:()=>db.from("cursos_historico").update({data:valor}).eq("id",atual.id)
          .eq("user_id",uid).eq("data",atual.data).select("id").single()
      };
    }
    const renovar=!!atual||s.concluir;
    if(renovar&&s.dispensa) return;
    return {
      titulo:(renovar?"Revalidação de ":"Curso inicial de ")+curso,
      descricao:"Data de realização · "+data(valor),
      acao:s.concluir?"Concluir":"Registar",sucesso:renovar?"Revalidação registada.":"Curso registado.",
      gravar:()=>db.rpc("cid_curso",{p_uid:uid,p_tipo:tipo,p_data:valor,p_nota:renovar?"Revalidação":null})
    };
  }
  async function guardar(apagar=false){
    const s=aberto;
    if(!autorizado(s)||s.ocupado||$("cursoForm").hidden) return;
    texto("cursoHistMsg","");
    const op=operacao(s,apagar);
    if(!op) return;
    const alvo=apagar?$("cursoHistDel"):$("cursoHistAdd");
    s.ocupado=true;
    ocultar();
    let gravado=false;
    try {
      const pedirConfirmacao=apagar?confirmarEliminacao:confirmar;
      const ok=await pedirConfirmacao(op.titulo,"N.º "+s.p.numero_operacional+" · "+op.descricao,op.acao);
      if(!autorizado(s)) return;
      mostrar();
      if(!ok){foco(alvo);return;}
      $("cursoForm").inert=true;
      $("cursoHistDel").disabled=$("cursoHistEdit").disabled=true;
      modal.setAttribute("aria-busy","true");
      texto("cursoHistMsg","A guardar…");
      // A operação de eliminação incide sobre a última data. Se o histórico
      // mudou entretanto, voltar a mostrá-lo antes de aceitar uma nova ação.
      const atuais=await consultar(s.uid);
      if(!autorizado(s)) return;
      const assinatura=linhas=>JSON.stringify(linhas.map(h=>[h.id,h.data,h.tipo]));
      if(assinatura(atuais)!==assinatura(s.todos)){
        invalidatePeople();await atualizar();
        if(autorizado(s)) preencher(s,atuais,"O histórico mudou. Confirma as datas antes de continuar.","aviso");
        return;
      }
      const {error}=await withTimeout(Promise.resolve(op.gravar()));
      if(!autorizado(s)) return;
      if(error){
        texto("cursoHistMsg",error.message||"Não foi possível guardar a data.","erro");
        return;
      }
      gravado=true;
      if(!s.editar) s.concluir=false;
      invalidatePeople();
      const [registos]=await Promise.all([consultar(s.uid),atualizar()]);
      if(autorizado(s)) preencher(s,registos,op.sucesso);
    } catch {
      if(!autorizado(s)) return;
      if(!modal.open) mostrar();
      invalidatePeople();
      espera(gravado?"A alteração foi guardada. Volta a consultar a ficha.":"Não foi possível confirmar a operação. Consulta o histórico antes de repetir.",true);
    } finally {
      if(aberto===s){
        s.ocupado=false;
        $("cursoForm").inert=false;
        $("cursoHistDel").disabled=$("cursoHistEdit").disabled=false;
        modal.removeAttribute("aria-busy");
      }
    }
  }
  $("cursoForm").onsubmit=ev=>{ev.preventDefault();guardar();};
  $("cursoHistEdit").onclick=()=>editar(true);
  $("cursoCancelar").onclick=()=>editar(false);
  $("cursoHistDel").onclick=()=>guardar(true);
  $("cursoRepetir").onclick=()=>{if(autorizado(aberto)) carregar(aberto,true);};
  const sair=()=>{if(!aberto?.ocupado) fechar();};
  modal.oncancel=ev=>{ev.preventDefault();sair();};
  modal.onclick=ev=>{if(ev.target===modal) sair();};
  $("cursoHistClose").onclick=sair;
  return {abrir,fechar};
}
