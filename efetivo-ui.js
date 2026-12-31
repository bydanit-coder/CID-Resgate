import {state,invalidatePeople,invalidateAllRegs,invalidateMyRegs} from "./state.js";
import {db,fetchAllPages} from "./api.js";
import {escape as e,formatDate as data,withTimeout} from "./utils.js";
import {hoje} from "./datas.js";
import {emCordas,emRT,interno,percentagem,corIndice} from "./prontidao.js";
import {companhias,tipos,estados,prazosCurso,possui,segue,membroTurno,origem,turnoDe,modalidades,normalizar,dispositivo,situacao,avisos,planoCursos,trimestres,proposta,csvProposta} from "./efetivo.js";

const $=id=>document.getElementById(id);
const primeiro=()=>({area:"equipas",grupo:"",prazo:"",ordem:"numero",filtros:{},selecionados:new Set(),pesquisa:""});
let vista=primeiro();
export function limparEfetivo(){vista=primeiro();}
export function irRevalidacoes(){vista=primeiro();vista.area="cursos";state.pesquisaFicha="";}
const autorizado=u=>u && state.user===u && state.profile?.role==="chefe_cordas" && $("tu").classList.contains("on");
const marcas=p=>`<span class="ef-tags">${[emCordas(p)&&"Cordas",emRT(p)&&"Teleférico"].filter(Boolean).map(t=>`<b>${t}</b>`).join("")||"<b>Sem equipa</b>"}</span>`;
const opcoes=(lista,atual="")=>Object.entries(lista).sort(([a],[b])=>a===""?-1:b===""?1:/^\d+$/.test(a)&&/^\d+$/.test(b)?Number(a)-Number(b):0).map(([v,n])=>`<option value="${e(v)}" ${v===String(atual)?"selected":""}>${e(n)}</option>`).join("");
const aberto=v=>v?"checked":"";
const estadoCor=n=>n==null?"none":corIndice(n);
const nomes={ru:"RU",ra:"RA",rt:"RT"};
const selo=(p,t)=>t==="ru" && possui(p,"ra")?"Dispensado por RA":!possui(p,t)?"Por indicar":
 !p["curso_"+t]?"Sem data":situacao(p,t).prazo==="caducado"?"Caducado":"Até "+data(situacao(p,t).fim);
const avisosHTML=p=>avisos(p).length?`<div class="ef-alertas">${avisos(p).map(e).join(" · ")}</div>`:"";
export function avisoResumo(pessoas){
 const todos=planoCursos(pessoas),cad=todos.filter(x=>x.prazo==="caducado").length,prox=todos.filter(x=>x.prazo==="proximo").length;
 const confirmar=pessoas.filter(p=>p.ativo && p.role!=="chefe_cordas" && avisos(p).some(x=>/sem data|por confirmar/.test(x))).length;
 return `<button type="button" class="ef-resumo surface" data-ef-pendentes><span><strong>Revalidações</strong>
 <small>${cad} em atraso · ${prox} até 90 dias · ${confirmar} ${confirmar===1?"ficha a confirmar":"fichas a confirmar"}</small></span><b aria-hidden="true">›</b></button>`;
}

export function camposEquipas(pref,p={equipa_cordas:false,equipa_rt:false}) {
 return `<div class="ef-config" id="${pref}Config">
   <fieldset><legend>Participação na instrução</legend>
     <div class="ef-escolhas"><label><input id="${pref}Cordas" type="checkbox" ${aberto(emCordas(p))}>Cordas CID</label>
     <label><input id="${pref}Tele" type="checkbox" ${aberto(emRT(p))}>Teleférico</label></div>
     <small id="${pref}Ambito"></small>
   </fieldset>
   <fieldset><legend>Qualificações e revalidações</legend>
    <div class="ef-qual"><b>Curso</b><b>Possui</b><b>Acompanhar</b>
    ${tipos.map(t=>`<strong>${nomes[t]}</strong><label><input type="checkbox" id="${pref}Tem${t}" aria-label="Possui ${nomes[t]}" ${aberto(possui(p,t))}></label>
      <label><input type="checkbox" id="${pref}Segue${t}" aria-label="Acompanhar ${nomes[t]}" ${aberto(segue(p,t))}></label>`).join("")}
    </div>
    <small>Com RA só se revalida o RA. O RT é independente. As datas podem ser inseridas depois.</small>
   </fieldset>
 </div>`;
}

export function sincronizarEquipas(pref,externo,alterado="",p=null){
 const cordas=$(pref+"Cordas"),tele=$(pref+"Tele");
 if (!cordas) return;
 if (p) {
   cordas.checked=emCordas(p);tele.checked=emRT(p);
   for(const t of tipos){$(pref+"Tem"+t).checked=possui(p,t);$(pref+"Segue"+t).checked=segue(p,t);}
 }
 cordas.disabled=externo;
 if(externo) cordas.checked=false;
 // A qualificação RT da CID implica integração no teleférico;
 // para externos, continua a ser uma decisão independente.
 const rtAuto=!externo && $(pref+"Temrt").checked;
 if(p) delete tele.dataset.manual;
 if(rtAuto){
   if(tele.dataset.manual==null) tele.dataset.manual=String(tele.checked);
   tele.checked=true;
 }else if(tele.dataset.manual!=null){
   tele.checked=tele.dataset.manual==="true";
   delete tele.dataset.manual;
 }
 tele.disabled=rtAuto;
 const ra=$(pref+"Temra").checked;
 for (const t of tipos){
   const tem=$(pref+"Tem"+t),segueCurso=$(pref+"Segue"+t);
   if(alterado===tem.id) segueCurso.checked=tem.checked;
   segueCurso.disabled=!tem.checked || (t==="ru"&&ra);
   if(segueCurso.disabled) segueCurso.checked=false;
 }
 $(pref+"Ambito").textContent=cordas.checked?(tele.checked?"Participa nas duas equipas.":"Participa apenas em cordas."):
  tele.checked?"Participa apenas no dispositivo de teleférico.":"Sem equipa. A ficha fica fora dos indicadores de prontidão.";
 if(rtAuto) $(pref+"Ambito").textContent+=" A inscrição no teleférico é automática com RT.";
}
export function lerEquipas(pref){
 return {equipa_cordas:$(pref+"Cordas").checked,equipa_rt:$(pref+"Tele").checked,
  qualificacoes:tipos.filter(t=>$(pref+"Tem"+t).checked),
  acompanhamento:tipos.filter(t=>$(pref+"Segue"+t).checked)};
}

const obterNome=p=>p.nome||String(p.email||"").split("@")[0].split(/[._-]/).filter(t=>t.length>1).map(t=>t[0].toUpperCase()+t.slice(1)).join(" ");
const encontrar=(p,termo)=>normalizar([p.numero_operacional,p.matricula,obterNome(p),origem(p),p.quartel].join(" ")).includes(normalizar(termo));
const rotulo=p=>[origem(p),p.quartel,turnoDe(p)].filter(Boolean).join(" · ");
const kpi=(n,t)=>`<span><b>${n}</b><small>${t}</small></span>`;
const chip=p=>`<strong>${e(p.numero_operacional)}${p.role==="chefe_turno"?" ★":""}</strong>`;
function pessoa(p,metricas,tele=false){
 const valor=tele||p.role==="externo" && emRT(p)?dispositivo([p],state).valor:metricas([p]).valor;
 return `<button type="button" class="ficha-btn ef-pessoa" ${p.ativo?`data-u="${e(p.id)}"`:`data-retomar-mat="${e(p.matricula)}"`}>
   ${chip(p)}<span><b>${e(obterNome(p)||"Operacional")}</b>
   <small>${e(rotulo(p))} · Mat. ${e(p.matricula)}</small>${marcas(p)}
   ${avisos(p).length?`<small class="ef-atencao">${avisos(p).length} por verificar</small>`:""}</span>
   <strong data-ef-cor="${estadoCor(valor)}">${!p.ativo?"Reativar":percentagem(valor)}</strong><i>›</i></button>`;
}

function equipas(pessoas,turnos,{metricas,anel}) {
 const cid=pessoas.filter(p=>p.role!=="externo"), equi=pessoas.filter(interno), efetivo=pessoas.filter(membroTurno),d=dispositivo(pessoas,state);
 const eTurno=grupo=>{
   const ec=grupo.filter(emCordas), et=grupo.filter(emRT);
   return '<div class="ef-par ef-turno-medidas"><span>Cordas · '+ec.length+' · '+percentagem(metricas(ec,state.moves.filter(m=>m.id!==state.specialMove?.id)).valor)+'</span><span>Teleférico · '+et.length+' · '+percentagem(dispositivo(et,state).valor)+'</span></div>';
 };
 const gestaoTurno=p=>`<div class="ef-membro">${pessoa(p,metricas)}
   <div class="ef-selecao"><span><small>${tipos.filter(t=>possui(p,t)).map(t=>nomes[t]).join(" · ")||"Qualificações por confirmar"}</small>
   <small>${emRT(p)?"Teleférico incluído":"Fora do teleférico"}</small></span>
   <button type="button" class="secondary ef-cordas" data-eqcordas="${e(p.id)}" aria-pressed="${emCordas(p)}" aria-label="Equipa de cordas · n.º ${e(p.numero_operacional)}">${emCordas(p)?"✓ Cordas":"Incluir em Cordas"}</button></div></div>`;
 const titulo=vista.grupo==="rt"?"Dispositivo de teleférico":vista.grupo==="fora"?"Sem equipa":vista.grupo==="ext"?"Externos":"Turno "+vista.grupo;
 if(vista.grupo){
   const grupo=vista.grupo==="rt"?d.grupo:vista.grupo==="fora"?pessoas.filter(p=>!emCordas(p)&&!emRT(p)):
    vista.grupo==="ext"?pessoas.filter(p=>p.role==="externo"):efetivo.filter(p=>String(p.turno_id)===vista.grupo);
   const turno=turnos.some(t=>String(t.id)===vista.grupo);
   const v=p=>vista.grupo==="rt"?dispositivo([p],state).valor:metricas([p]).valor;
   grupo.sort((a,b)=>(vista.ordem==="menor"?(v(a)??101)-(v(b)??101):vista.ordem==="avisos"?avisos(b).length-avisos(a).length:0)||Number(a.numero_operacional)-Number(b.numero_operacional));
   return `<div class="ef-sub"><button type="button" class="secondary" data-grupo="">‹ Equipas</button>
     <select id="efOrdenar" aria-label="Ordenar operacionais">${opcoes({numero:"Número",menor:"Menor prontidão",avisos:"Mais avisos"},vista.ordem)}</select></div>
     <h3>${e(titulo)} · ${grupo.length}</h3>
     ${turno?eTurno(grupo)+'<small>Seleciona quem integra Cordas. O RT da CID conta automaticamente no teleférico.</small>':""}
     <div class="ef-dir surface">${grupo.map(p=>turno?gestaoTurno(p):pessoa(p,metricas,vista.grupo==="rt")).join("")||'<p class="empty">Sem elementos neste grupo.</p>'}</div>`;
 }
 const fora=pessoas.filter(p=>!emCordas(p)&&!emRT(p));
 return `<div class="ef-kpis surface">${kpi(cid.length,"CID")}${kpi(equi.filter(emCordas).length,"Cordas")}${kpi(d.elegiveis,"Teleférico")}${kpi(pessoas.length-cid.length,"Externos")}</div>
 <div class="ef-turnos">${turnos.map(t=>{
   const grupo=efetivo.filter(p=>p.turno_id===t.id),met=metricas(grupo);
   return `<section class="surface ef-turno"><button type="button" data-grupo="${e(t.id)}">
     <span><b>Turno ${e(t.id)} <i>›</i></b><small>${grupo.length} ${grupo.length===1?"elemento":"elementos"}</small></span>${anel(met.pct,56,6)}</button>
     ${eTurno(grupo)}
     <div class="ef-mini">${grupo.slice(0,grupo.length>4?3:4).map(p=>{
       const v=metricas([p]).valor;
       return `<button class="ficha-turno ficha-btn" type="button" data-u="${e(p.id)}" data-ef-cor="${estadoCor(v)}"
         aria-label="Ficha ${e(p.numero_operacional)} · ${modalidades(p)} · ${percentagem(v)}">${chip(p)}<small>${percentagem(v)}${emRT(p)?emCordas(p)?" · T":" · ST":""}</small></button>`;
     }).join("")}${grupo.length>4?`<button class="ef-mais" type="button" data-grupo="${e(t.id)}">+${grupo.length-3} ›</button>`:""}</div></section>`;
 }).join("")}</div>
 <button type="button" class="ef-dispositivo surface" data-grupo="rt">${anel(d.pct,64,7)}
 <span><strong>Dispositivo de teleférico</strong><small>${d.elegiveis-d.externos} da CID · ${d.externos} externos</small></span><i>›</i></button>
 <div class="ef-dupla"><button class="secondary" type="button" data-grupo="ext">Externos · ${pessoas.length-cid.length} ›</button>
 <button class="secondary" type="button" data-grupo="fora">Sem equipa · ${fora.length} ›</button></div>
 ${avisoResumo(pessoas)}`;
}

function formularioOperacional(turnos){
 const opcoesTurno=turnos.map(t=>`<option value="${e(t.id)}">${e(t.nome)}</option>`).join("");
 return `<details class="novo-op">
  <summary>
   <span class="op-novo">+ Operacional</span>
   <span class="op-aberto"><strong id="opTitulo">Novo operacional</strong>
     <span>Fechar <svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><path d="M6 6l12 12M6 18 18 6"/></svg></span>
   </span>
  </summary>
  <form class="op-ficha surface" id="opFicha" novalidate>
    <div class="op-identidade">
      <div class="op-numeros">
        <label>Matrícula<input id="opMat" type="text" inputmode="numeric" maxlength="4" placeholder="4 algarismos" autocomplete="off" required></label>
        <label>N.º operacional<input id="opNum" type="text" inputmode="numeric" maxlength="4" autocomplete="off" required></label>
      </div>
      <label>Nome<input id="opNome" type="text" maxlength="96" autocomplete="off" required></label>
      <label>Companhia<select id="opCompanhia" required><option value="">Selecionar companhia</option>
       ${companhias.map(c=>`<option value="${e(c)}">${e(c)}</option>`).join("")}</select></label>
      <label><span id="opTurnoLabel">Turno</span><select id="opTurno"><option value="">Selecionar turno</option>${opcoesTurno}</select></label>
      <label id="opQuartelWrap" class="hide">Quartel de origem (opcional)<input id="opQuartel" type="text" maxlength="80" autocomplete="off" disabled></label>
    </div>
    <div class="op-ambito">
      ${camposEquipas("op")}
      <div class="op-acesso hide" id="opAcessoWrap">
        <label for="opAcesso"><input id="opAcesso" type="checkbox" aria-describedby="opAcessoAjuda" disabled>
          <span><strong>Permitir acesso à app</strong><small id="opAcessoAjuda"></small></span>
        </label>
        <label id="opEmailWrap" class="hide">E-mail institucional<input type="email" id="opEmail" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="nome.apelido@cm-lisboa.pt" disabled></label>
      </div>
      <small id="opAvisoRT" class="hide">Para incluir este operacional no dispositivo de teleférico, abre a ficha depois de guardar.</small>
    </div>
    <div class="op-rodape"><button class="secondary" type="button" id="opCancelar">Cancelar</button>
     <button id="opAdd" class="primary" type="button">Registar operacional</button></div>
  </form>
 </details>`;
}

function ligarNovoOperacional(novo,todos,turnos){
 const ficha=$("opFicha"),companhia=$("opCompanhia"),acesso=$("opAcesso"),email=$("opEmail");
 let anterior=null;
 function atualizar(alterado="",preencher=null){
   const cid=companhia.value==="CID", externo=!!companhia.value&&!cid;
   const vinculada=!!anterior?.auth_id;
   const instrucao=$("opCordas").closest("fieldset");
   instrucao.classList.toggle("hide",!cid);
   instrucao.disabled=!cid;
   if(!cid){
     $("opCordas").checked=$("opTele").checked=false;
     delete $("opTele").dataset.manual;
   }
   sincronizarEquipas("op",!cid,alterado,preencher);
   $("opTurno").required=cid;
   $("opTurnoLabel").textContent=externo?"Turno de origem (opcional)":"Turno";
   $("opQuartelWrap").classList.toggle("hide",!externo);
   $("opQuartel").disabled=!externo;
   $("opAvisoRT").classList.toggle("hide",!externo||!$("opTemrt").checked||!!anterior?.equipa_rt);
   $("opAcessoWrap").classList.toggle("hide",!cid);
   acesso.disabled=!cid||vinculada;
   if(acesso.disabled) acesso.checked=cid&&vinculada;
   const pedirEmail=cid&&acesso.checked&&!vinculada;
   if(!pedirEmail) email.value="";
   email.disabled=!pedirEmail;
   email.required=pedirEmail;
   $("opEmailWrap").classList.toggle("hide",!pedirEmail);
   $("opAcessoAjuda").textContent=vinculada&&cid
     ?"A conta associada volta a ter acesso com a reativação da ficha."
     :"O operacional pode registar os seus treinos e consultar a equipa do turno.";
 }
 function preencherFicha(p){
   anterior=p;
   $("opTitulo").textContent=p?"Reativar operacional":"Novo operacional";
   $("opAdd").textContent=p?"Reativar ficha":"Registar operacional";
   $("opNome").value=p?.nome||"";
   $("opNum").value=p?.numero_operacional||"";
   $("opQuartel").value=p?.quartel||"";
   $("opTurno").value=p?.turno_id||turnos.find(t=>t.nome===p?.turno_origem)?.id||"";
   companhia.value=p?(p.role==="externo"?p.companhia||"":"CID"):"";
   if(companhia.selectedIndex<0) companhia.value="";
   acesso.checked=false;
   atualizar("",p||{equipa_cordas:false,equipa_rt:false});
 }
 $("opMat").oninput=()=>{
   const p=todos.find(x=>!x.ativo && String(x.matricula)===$("opMat").value.trim());
   if(p||anterior) preencherFicha(p||null);
 };
 companhia.onchange=()=>atualizar();
 acesso.onchange=()=>{atualizar();if(!email.disabled) email.focus();};
 $("opConfig").onchange=ev=>atualizar(ev.target.id);
 ficha.onsubmit=ev=>{ev.preventDefault();$("opAdd").click();};
 $("opCancelar").onclick=()=>{novo.open=false;};
 novo.ontoggle=()=>{
   $("efConsulta").classList.toggle("hide",novo.open);
   $("tum").className="msg";$("tum").textContent="";
   if(!novo.open){
     ficha.reset();preencherFicha(null);
     novo.querySelector("summary").focus({preventScroll:true});
   }
   if(novo.isConnected&&novo.closest("#tu").classList.contains("on")) window.scrollTo(0,0);
 };
 atualizar();
}


export function montarEfetivo(box,turnos,hooks){
 const usuario=state.user;
 const todos=state.people.filter(p=>p.role!=="chefe_cordas");
 const ativos=todos.filter(p=>p.ativo);
 box.innerHTML=`<div class="ef-topo"><h2>Efetivo</h2>${formularioOperacional(turnos)}</div>
 <div id="efConsulta">
 <div class="ef-nav" role="group" aria-label="Gestão do efetivo">${Object.entries({equipas:"Equipas",diretorio:"Diretório",cursos:"Revalidações"}).map(([k,n])=>`<button type="button" data-ef="${k}">${n}</button>`).join("")}</div>
 <div id="efPesquisa"><input id="procurarFicha" type="search" autocomplete="off" placeholder="Nome, n.º, matrícula ou quartel" aria-label="Procurar ficha"></div>
 <div id="resultadosFicha" class="ef-dir surface hide" aria-live="polite"></div>
 <div id="listaTurnos"></div></div><div id="tum" class="msg" role="alert"></div>`;
 const pesquisa=$("procurarFicha"),saida=$("listaTurnos"),res=$("resultadosFicha");
 pesquisa.value=state.pesquisaFicha||"";
 const novo=box.querySelector(".novo-op");
 ligarNovoOperacional(novo,todos,turnos);
 const mostrar=()=>{
   if(!autorizado(usuario)||!saida.isConnected) return;
   box.querySelectorAll("[data-ef]").forEach(b=>b.setAttribute("aria-pressed",String(vista.area===b.dataset.ef)));
   $("efPesquisa").classList.toggle("hide",vista.area==="cursos");
   const q=pesquisa.value.trim();
   state.pesquisaFicha=q;
   const filtrado=!!q&&vista.area!=="cursos";
   saida.classList.toggle("hide",filtrado);
   res.classList.toggle("hide",!filtrado);
   if(filtrado) {
     res.innerHTML=todos.filter(p=>encontrar(p,q)).map(p=>pessoa(p,hooks.metricas)).join("")||'<p class="empty">Nenhum operacional encontrado.</p>';
     return;
   }
   res.replaceChildren();
   if(vista.area==="cursos") return revalidacoes(saida,ativos,hooks);
   saida.innerHTML=vista.area==="equipas"?equipas(ativos,turnos,hooks):`<div class="ef-sub"><h3>Diretório · ${todos.length}</h3></div>
     <div class="ef-dir surface">${todos.map(p=>pessoa(p,hooks.metricas)).join("")||'<p class="empty">Nenhuma ficha.</p>'}</div>`;
   if($("efOrdenar")) $("efOrdenar").onchange=ev=>{vista.ordem=ev.target.value;mostrar();};
 };
 pesquisa.oninput=mostrar;
 box.querySelectorAll("[data-ef]").forEach(b=>b.onclick=()=>{
   vista.area=b.dataset.ef;vista.grupo="";pesquisa.value="";novo.open=false;mostrar();
 });
 let aGuardar=false;
 saida.onclick=async ev=>{
   const selecao=ev.target.closest("[data-eqcordas]");
   if(selecao){
     ev.stopPropagation();
     if(aGuardar||!autorizado(usuario)||!selecao.isConnected)return;
     const p=state.people.find(x=>String(x.id)===selecao.dataset.eqcordas && membroTurno(x));
     if(!p||String(p.turno_id)!==vista.grupo)return;
     const incluir=!emCordas(p);
     aGuardar=true;selecao.disabled=true;
     try{
       const ok=await hooks.confirmar(incluir?"Incluir em Cordas":"Retirar de Cordas",
         "N.º "+p.numero_operacional+" · "+(incluir?"Passa a contar":"Deixa de contar")+" para a prontidão de Cordas. O histórico e o teleférico mantêm-se.","Guardar");
       if(!ok||!autorizado(usuario)||!selecao.isConnected)return;
       const {error}=await withTimeout(Promise.resolve(db.from("profiles").update({equipa_cordas:incluir})
         .eq("id",p.id).eq("versao_efetivo",p.versao_efetivo).select("id").single()));
       if(error)throw error;
       invalidatePeople();invalidateAllRegs();invalidateMyRegs();
       if(!autorizado(usuario)||!selecao.isConnected)return;
       await hooks.atualizar();hooks.toast("Participação atualizada.","ok");
     }catch{
       invalidatePeople();
       if(autorizado(usuario)){
         try{await hooks.atualizar();}catch{}
         hooks.toast("Confirma a participação atualizada antes de repetir.","err",6000);
       }
     }finally{aGuardar=false;selecao.disabled=false;}
     return;
   }
   const g=ev.target.closest("[data-grupo]");
   if(g){vista.grupo=g.dataset.grupo;mostrar();box.scrollIntoView({block:"start"});}
   if(ev.target.closest("[data-ef-pendentes]")) box.querySelector('[data-ef="cursos"]').click();
 };
 mostrar();
}

function revalidacoes(saida,ativos,hooks){
 const lista=planoCursos(ativos),f=vista.filtros;
 const op=(id,texto,pares)=>`<label>${texto}<select data-filtro="${id}">${opcoes({"":"Todos",...pares},f[id])}</select></label>`;
 const unicos=valores=>Object.fromEntries([...new Set(valores.filter(Boolean))].sort().map(v=>[v,v]));
 const anos=unicos([hoje().slice(0,4),String(+hoje().slice(0,4)+1),...lista.map(x=>x.fim?.slice(0,4))]);
 const meses=Object.fromEntries("Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez".split(" ").map((m,i)=>[String(i+1).padStart(2,"0"),m]));
 const ano=f.ano||hoje().slice(0,4);
 const pendentes=ativos.filter(p=>avisos(p).some(x=>/por confirmar|RU inicial/.test(x)));
 saida.innerHTML=`<div class="ef-prazos"></div>
 <div class="ef-criterios surface">
 <input id="efBuscaCurso" type="search" aria-label="Pesquisar revalidações" placeholder="Nome, número ou matrícula" value="${e(vista.pesquisa)}">
 <details id="efFiltros" ${Object.values(f).some(Boolean)?"open":""}><summary>Filtros <span>${Object.values(f).filter(Boolean).length||""}</span></summary>
 <div class="ef-grid">
 ${op("t","Curso",nomes)}${op("estado","Processo",estados)}
 ${op("companhia","Companhia",unicos(ativos.map(origem)))}${op("quartel","Quartel",unicos(ativos.map(p=>p.quartel)))}
 ${op("turno","Turno",unicos(ativos.map(turnoDe)))}${op("ano","Ano de validade",anos)}${op("mes","Mês de validade",meses)}
 <button type="button" class="secondary" id="efLimpar">Limpar filtros</button></div></details></div>
 <details class="ef-ano surface"><summary>Plano anual de revalidações</summary>
 <label>Ano <select id="efAno">${opcoes(anos,vista.ano||ano)}</select></label><div id="efPlano"></div>
 <small>Por fim de validade. Considera a pesquisa, a origem, o curso e o processo. As datas em falta ficam fora da previsão.</small></details>
 ${pendentes.length?`<details class="surface ef-ano"><summary>Qualificações a confirmar · ${pendentes.length}</summary>${pendentes.map(p=>`<button type="button" class="ficha-btn ef-pendente" data-u="${e(p.id)}">${chip(p)}<small>${avisos(p).map(e).join(" · ")}</small></button>`).join("")}</details>`:""}
 <div id="efListaCursos"></div>`;
 const atualizar=()=>{
   const base=lista.filter(x=>(!vista.pesquisa||encontrar(x.p,vista.pesquisa))&&(!f.t||x.t===f.t)&&(!f.estado||x.estado===f.estado)&&
    (!f.companhia||origem(x.p)===f.companhia)&&(!f.quartel||x.p.quartel===f.quartel)&&(!f.turno||turnoDe(x.p)===f.turno));
   const periodo=base.filter(x=>(!f.ano||x.fim?.startsWith(f.ano))&&(!f.mes||x.fim?.slice(5,7)===f.mes));
   const visiveis=periodo.filter(x=>!vista.prazo||vista.prazo===x.prazo);
   const anoEf=$("efAno").value, tr=trimestres(base,anoEf);
   const soma=[...tipos,"total"].map(k=>tr.reduce((a,x)=>a+x[k],0));
   $("efPlano").innerHTML=`<table><thead><tr><th>${anoEf}</th><th>RU</th><th>RA</th><th>RT</th><th>Total</th></tr></thead>
    <tbody>${tr.map((x,i)=>`<tr><th>${i+1}.º trim.</th><td>${x.ru}</td><td>${x.ra}</td><td>${x.rt}</td><td>${x.total}</td></tr>`).join("")}</tbody>
    <tfoot><tr><th>Total</th>${soma.map(v=>`<td>${v}</td>`).join("")}</tr></tfoot></table>`;
   const grupos=saida.querySelector(".ef-prazos");
   grupos.innerHTML=Object.entries(prazosCurso).slice(0,4).map(([k,v])=>`<button type="button" class="surface" data-prazo="${k}" aria-pressed="${vista.prazo===k}">
     ${kpi(periodo.filter(x=>x.prazo===k).length,v)}</button>`).join("");
   grupos.onclick=ev=>{const b=ev.target.closest("[data-prazo]");if(b){vista.prazo=vista.prazo===b.dataset.prazo?"":b.dataset.prazo;atualizar();}};
   const out=$("efListaCursos");
   const marcados=()=>visiveis.filter(x=>vista.selecionados.has(x.chave));
   const selecionados=marcados().length;
   out.innerHTML=`<div class="ef-sub"><h3>${visiveis.length} ${visiveis.length===1?"curso":"cursos"}</h3>
   ${vista.prazo?'<button class="secondary" type="button" id="efPrazoTodos">Ver todos</button>':""}</div>
   ${visiveis.length?`<div class="ef-proposta">
     <label><input id="efMarcar" type="checkbox" ${aberto(selecionados===visiveis.length)}> Selecionar todos</label>
     <span id="efConta">${selecionados} na proposta</span>
     <button id="efCsv" class="secondary" type="button" ${selecionados?"":"disabled"}>CSV · Excel</button>
     <button id="efPdf" class="primary" type="button" ${selecionados?"":"disabled"}>Imprimir / PDF</button>
   </div>`:""}
   <div class="surface ef-cursos">${visiveis.map((x,i)=>{
    const p=x.p,proc=x.estado==="agendado"&&x.prevista<hoje()?"Confirmar realização":estados[x.estado];
    return `<article class="ef-linha" data-prazo="${x.prazo}">
      <label><input type="checkbox" class="ef-check" aria-label="Incluir ${e(p.numero_operacional)} ${nomes[x.t]}" value="${i}" ${aberto(vista.selecionados.has(x.chave))}></label>
      <button type="button" class="ficha-btn ef-alvo" data-u="${e(p.id)}"><strong>${e(p.numero_operacional)} · ${e(obterNome(p)||"Operacional")}</strong><small>${e(rotulo(p))}</small></button>
      <span class="ef-prazo"><b>${nomes[x.t]}</b><small>${x.fim?(x.dias<0?"Caducou a ":x.dias===0?"Válido até hoje · ":"Até ")+data(x.fim):"Data em falta"}</small></span>
      <button type="button" class="secondary ef-processo" data-processo="${i}">${proc}${x.prevista?" · "+data(x.prevista):""} ›</button>
    </article>`;
   }).join("")||'<p class="empty">Sem cursos para estes critérios.</p>'}</div>`;
   if ($("efPrazoTodos")) $("efPrazoTodos").onclick=()=>{vista.prazo="";atualizar();};
   if(!visiveis.length) return;
   $("efMarcar").onchange=ev=>{for(const x of visiveis) vista.selecionados[ev.target.checked?"add":"delete"](x.chave);atualizar();};
   out.querySelectorAll(".ef-check").forEach(cb=>cb.onchange=()=>{
     vista.selecionados[cb.checked?"add":"delete"](visiveis[cb.value].chave);
     const n=marcados().length;
     $("efConta").textContent=n+" na proposta";$("efMarcar").checked=n===visiveis.length;
     $("efCsv").disabled=$("efPdf").disabled=!n;
   });
   out.querySelectorAll("[data-processo]").forEach(b=>b.onclick=()=>processo(visiveis[b.dataset.processo],hooks));
   $("efCsv").onclick=()=>{
     if(!autorizado(hooks.usuario)) return;
     const a=document.createElement("a");
     a.href=URL.createObjectURL(new Blob([csvProposta(proposta(marcados(),obterNome))],{type:"text/csv;charset=utf-8"}));
     a.download="CID-revalidacoes-"+hoje()+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   };
   $("efPdf").onclick=()=>{
     if(!autorizado(hooks.usuario)) return;
     const [cols,...linhas]=proposta(marcados(),obterNome);
     $("printArea").innerHTML=`<section class="ef-impressao"><h2>Proposta de revalidação · CID</h2><p>${data(hoje())} · ${linhas.length} cursos</p>
      <table><thead><tr>${cols.map(c=>`<th>${e(c)}</th>`).join("")}</tr></thead><tbody>
      ${linhas.map(r=>`<tr>${r.map(c=>`<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
     window.print();
   };
 };
 saida.querySelectorAll("[data-filtro]").forEach(s=>s.onchange=()=>{
   f[s.dataset.filtro]=s.value;if(s.dataset.filtro==="ano"&&s.value) vista.ano=$("efAno").value=s.value;
   saida.querySelector("#efFiltros summary span").textContent=Object.values(f).filter(Boolean).length||"";
   atualizar();
 });
 $("efBuscaCurso").oninput=ev=>{vista.pesquisa=ev.target.value;atualizar();};
 $("efAno").onchange=ev=>{vista.ano=ev.target.value;atualizar();};
 $("efLimpar").onclick=()=>{vista.pesquisa=vista.prazo="";vista.filtros={};revalidacoes(saida,ativos,hooks);};
 atualizar();
}

function processo(x,hooks) {
 const {p,t}=x;
 const modal=document.createElement("dialog");
 modal.id="efProcesso";
 modal.setAttribute("aria-labelledby","efTitulo");
 modal.className="ef-modal";
 modal.innerHTML=`<form>
  <h3 id="efTitulo">${nomes[t]} · N.º ${e(p.numero_operacional)}</h3>
  <p>${e(obterNome(p))} · ${x.fim?"Validade até "+data(x.fim):"Validade por confirmar"}</p>
  <label>Processo<select id="efEstado">${opcoes({...estados,concluido:"Concluir com data realizada"},x.estado==="concluido"?"pendente":x.estado)}</select></label>
  <label id="efAgendar">Data prevista<input id="efPrevista" type="date" min="${hoje()}" value="${e(x.prevista||"")}"></label>
  <small>O agendamento não altera a validade. Para concluir, regista a data em que o curso foi realizado.</small>
  <div class="ef-dupla"><button class="secondary" type="button">Cancelar</button><button type="submit" class="primary">Continuar</button></div>
 </form>`;
 $("tu").append(modal);
 modal.onclose=()=>modal.remove();
 modal.querySelector(".secondary").onclick=()=>modal.close();
 $("efEstado").onchange=()=>{
   const agenda=$("efEstado").value==="agendado";
   $("efAgendar").classList.toggle("hide",!agenda);
   $("efPrevista").disabled=!agenda;$("efPrevista").required=agenda;
 };
 $("efEstado").onchange();
 modal.querySelector("form").onsubmit=async ev=>{
   ev.preventDefault();
   const estado=$("efEstado").value,prevista=estado==="agendado"?$("efPrevista").value:null;
   modal.close();
   if(!autorizado(hooks.usuario)) return;
   if(estado==="concluido") return hooks.curso(p.id,"curso_"+t,true);
   const ok=await hooks.confirmar("Revalidação de "+nomes[t],`N.º ${p.numero_operacional} · ${estados[estado]}${prevista?" · "+data(prevista):""}`,"Guardar");
   if(!ok||!autorizado(hooks.usuario)) return;
   try {
     const {error}=await withTimeout(db.rpc("cid_processo",{p_uid:p.id,p_tipo:t,p_estado:estado,p_prevista:prevista,p_versao:p.versao_efetivo}));
     if(error) throw error;
     invalidatePeople();
     if(autorizado(hooks.usuario)){await hooks.atualizar();hooks.toast("Processo atualizado.","ok");}
   }catch{if(autorizado(hooks.usuario))hooks.toast("Atualiza a ficha e confirma o processo antes de repetir.","err");}
 };
 modal.showModal();
}

export function resumoFicha(p,metricas,anel) {
 const valores=[];
 if(interno(p)&&emCordas(p)&&emRT(p)) valores.push(["Geral",metricas([p]).valor]);
 if(emCordas(p)) valores.push(["Cordas",metricas([p],state.moves.filter(m=>m.id!==state.specialMove?.id)).valor]);
 if(emRT(p)) valores.push(["Teleférico",dispositivo([p],state).valor]);
 return `<section class="surface ef-perfil">
   <small>${e(rotulo(p))} · Matrícula ${e(p.matricula)}</small>
   <h2>${e(p.numero_operacional)} · ${e(obterNome(p)||"Operacional")}</h2>
   ${p.role==="chefe_turno"?"<small>★ Chefe de turno</small>":p.gestor?"<small>Gestor</small>":""}
   ${marcas(p)}
   ${valores.length?`<div class="ef-aneis">${valores.map(([n,v])=>`<div>${anel(v==null?null:Math.round(v),68,7)}<small>${n}</small></div>`).join("")}</div>`:""}
   ${avisosHTML(p)}
 </section>
 <details id="efEditar" class="surface ef-ano"><summary>Participação e qualificações</summary>
   <div class="ef-grid">
    <label>Nome<input id="efNome" maxlength="96" value="${e(p.nome||"")}" placeholder="${e(obterNome(p))}"></label>
    ${p.role==="externo"?`<label>Companhia<select id="efCompanhia">
      ${!companhias.includes(p.companhia)?`<option value="${e(p.companhia||"")}">${e(p.companhia||"Selecionar companhia")}</option>`:""}
      ${companhias.filter(c=>c!=="CID").map(c=>`<option${c===p.companhia?" selected":""}>${e(c)}</option>`).join("")}
    </select></label>`:""}
    <label>Quartel<input id="efQuartel" maxlength="80" value="${e(p.quartel)}"></label>
   </div>
   ${camposEquipas("ef",p)}
   <button id="efGuardar" type="button" class="primary">Guardar alterações</button>
 </details>
 <section class="ef-validade surface"><h3>Cursos</h3>
   ${tipos.map(t=>{
     const x=situacao(p,t);
     return `<button type="button" class="curso-btn" data-c="curso_${t}" data-prazo="${segue(p,t)?x.prazo:"inativo"}">
       <strong>${nomes[t]}</strong><span>${selo(p,t)}<small>${x.data?"Curso · "+data(x.data):"Sem data registada"}</small></span>
       <small>${segue(p,t)?estados[x.estado]+(x.prevista?" · "+data(x.prevista):""):possui(p,t)?"Sem acompanhamento":"Histórico"}</small><i>›</i>
     </button>`;
    }).join("")}
 </section>`;
}
export function ligarFicha(p,hooks) {
 const usuario=state.user;
 sincronizarEquipas("ef",p.role==="externo");
 $("efConfig").onchange=ev=>sincronizarEquipas("ef",p.role==="externo",ev.target.id);
 const btn=$("efGuardar");
 btn.onclick=async()=>{
   if(!autorizado(usuario)||btn.disabled)return;
   const patch={...lerEquipas("ef"),nome:$("efNome").value.trim()||null,quartel:$("efQuartel").value.trim()||null,
     companhia:$("efCompanhia")?.value.trim()||null};
   if(p.role==="externo"&&!patch.companhia&&!patch.quartel) return hooks.toast("Indica a companhia ou o quartel de origem.","err");
   if(p.role==="externo"&&patch.companhia?.toUpperCase()==="CID") return hooks.toast("Usa a opção Importar para a CID no menu da ficha.","err");
   const retirados=tipos.filter(t=>segue(p,t)&&!patch.acompanhamento.includes(t));
   const texto=`N.º ${p.numero_operacional} · ${modalidades({...p,...patch})}. ${retirados.length?"Deixar de acompanhar "+retirados.join(", ").toUpperCase()+". ":""}O histórico mantém-se.`;
   const transferir=p.role==="externo" && patch.companhia!==(p.companhia||null);
   const ok=transferir
     ?await hooks.confirmarTransferencia("Alterar companhia",`${texto} Nova companhia: ${patch.companhia}.`,"Guardar")
     :await hooks.confirmar("Guardar ficha",texto,"Guardar");
   if(!ok||!autorizado(usuario)||!btn.isConnected)return;
   btn.disabled=true;
   try {
     const {error}=await withTimeout(Promise.resolve(db.from("profiles").update(patch).eq("id",p.id)
       .eq("versao_efetivo",p.versao_efetivo).select("id").single()));
     if(error) throw error;
     invalidatePeople();invalidateAllRegs();invalidateMyRegs();
     if(!autorizado(usuario)||!btn.isConnected)return;
     await hooks.atualizar(p.id);hooks.toast("Ficha atualizada.","ok");
   } catch {
     invalidatePeople();
     if(autorizado(usuario))hooks.toast("A ficha pode ter mudado. Atualiza antes de repetir.","err",6000);
   } finally {btn.disabled=false;}
 };
 const historico=$("efTreinos");
 if(!historico)return;
 historico.ontoggle=async()=>{
   if(!historico.open||historico.dataset.lido)return;
   const alvo=historico.querySelector("div");
   alvo.textContent="A consultar…";historico.dataset.lido="1";
   try{
     const {data:linhas,error}=await fetchAllPages((lo,hi)=>db.from("registos")
      .select("id,realizado_em,manobra_id,posicao,manobras(nome)",{count:"exact"}).eq("user_id",p.id)
      .order("realizado_em",{ascending:false}).order("id",{ascending:false}).range(lo,hi));
     if(error)throw error;
     if(!autorizado(usuario)||!historico.isConnected)return;
     const nomes=Object.fromEntries(linhas.map(x=>[x.manobra_id,x.manobras?.nome||"Manobra"]));
     alvo.innerHTML=`<select aria-label="Filtrar histórico por manobra">${opcoes({"":"Todas as manobras",...nomes})}</select><ul></ul>`;
     const filtro=alvo.querySelector("select");
     filtro.onchange=()=>{alvo.querySelector("ul").innerHTML=linhas.filter(x=>!filtro.value||String(x.manobra_id)===filtro.value)
       .map(x=>`<li><time>${data(x.realizado_em)}</time>${e(nomes[x.manobra_id])}${x.posicao?" · "+["","1","2","T","VE"][x.posicao]:""}</li>`).join("")||"<li>Sem treinos registados.</li>";};
     filtro.onchange();
   }catch{alvo.textContent="Não foi possível consultar os treinos. Volta a abrir para repetir."; delete historico.dataset.lido;}
 };
}
