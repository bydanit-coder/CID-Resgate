import { escape as esc, formatDate, isSpecialMove } from "./utils.js";
import { hoje } from "./datas.js";
import { aplicavel, interno, percentagem } from "./prontidao.js";
import { prioridades, cobertura, prazos, evolucao, nomePosicao, inicioJanela, JANELA } from "./instrucao.js";

const plural = (n,um,varios) => n + " " + (n===1 ? um : varios);
const idPessoa = p => "N.º " + esc(p.numero_operacional || p.nome || "—") + (p.role==="externo"?" · "+esc(p.companhia||p.quartel||"Externo"):" · T"+esc(p.turno_id));
const vazio = txt => `<p class="ip-vazio">${txt}</p>`;
const pagina = (itens, limite, desenhar) => `<ul class="ip-lista">${itens.slice(0,limite).map(desenhar).join("")}</ul>` +
  (limite < itens.length ? `<button type="button" class="ip-mais" data-mais>Ver mais · ${itens.length-limite} restantes</button>` : "");

function treinos(lista, individual, limite, atalhos) {
  if (!lista.length) return vazio("Todas as manobras de resgate com cordas estão a verde.");
  return `<p class="ip-titulo">Resgate com cordas</p>
    <p class="ip-nota">Confirma primeiro os casos sem registo. Seguem-se as manobras com a prática mais antiga.</p>` +
    pagina(lista,limite,(x,i) => {
      const texto = x.data ? "Última prática em " + formatDate(x.data) : "Confirmar histórico";
      const valor = x.data ? x.dias+" dias" : "Sem registo";
      const nome = `<strong>${esc(x.nome)}</strong>`;
      const ir = atalhos ? `<button data-ir-manobra="${esc(x.manobra)}" type="button" aria-label="Localizar ${esc(x.nome)}${individual?"":" · "+idPessoa(x.p)}">${nome}</button>` : nome;
      return `<li class="ip-item">
        <span class="ip-ordem">${String(i+1).padStart(2,"0")}</span>
        <div>${ir}<small>${individual ? "" : idPessoa(x.p)+" · "}${texto}</small></div>
        <span class="ip-selo ip-${x.cor}">${valor}</span>
      </li>`;
    });
}

function posicoes(lista,ref) {
  if (!lista.length) return vazio("Sem operacionais elegíveis para o Teleférico.");
  const min = lista[0].recentes;
  const menos = lista.filter(x => x.recentes === min).map(x => nomePosicao(x.n));
  const descricao = menos.length===4 ? "A mesma cobertura nas quatro posições" :
    (menos.length===1 ? "Menor cobertura na posição " : "Menor cobertura nas posições ")+menos.join(", ");
  return `<p class="ip-titulo">${descricao}</p>
    <p class="ip-nota">Operacionais com prática de ${formatDate(inicioJanela(ref))} a ${formatDate(ref)}. Abre cada posição para ver quem não tem prática registada nestes ${JANELA} dias.</p>
    ${lista.map(x => `<details class="ip-pos">
      <summary><b>${nomePosicao(x.n)}</b><span class="ip-barra"><i style="width:${100*x.recentes/x.total}%"></i></span>
        <strong>${x.recentes} de ${x.total}</strong><span class="ip-seta" aria-hidden="true"></span></summary>
      <div>${x.semPraticaRecente.length ? x.semPraticaRecente.map(({p,data}) => `<p>${idPessoa(p)} <span>${data ? formatDate(data) : "Sem registo"}</span></p>`).join("") : "Todos com prática recente."}</div>
    </details>`).join("")}`;
}

const prazoTexto = x => x.dias == null ? "Verificar" : x.dias < 0 ? "Caducado" : x.dias===0 ? "Último dia" :
  x.dias===1 ? "Até amanhã" : x.dias + " dias";
function cursos(lista,individual,limite) {
  if (!lista.length) return vazio("Sem datas de cursos registadas.");
  const alertas = lista.filter(x => x.grupo !== "valido").length;
  return `<p class="ip-nota">${alertas ? "Os avisos incluem datas por confirmar, cursos caducados e validades que terminam em até 30 ou 90 dias." : "Sem alertas nos próximos 90 dias."} O RA substitui o RU nesta lista. O curso é válido até ao fim do dia indicado.</p>` +
    pagina(lista,limite,x => {
      const cor = ({verificar:"k",caducado:"k",hoje:"r",proximo:"r",planear:"y",valido:"g"})[x.grupo];
      return `<li class="ip-item">
        <span class="ip-tipo">${x.tipo.toUpperCase()}</span>
        <div><strong>${individual ? "Validade" : idPessoa(x.p)}</strong>
        <small>${x.fim ? formatDate(x.fim) : "Data por confirmar"}</small></div>
        <span class="ip-selo ip-${cor}">${prazoTexto(x)}</span>
      </li>`;
    });
}

const meses = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
function grafico(serie,comAuditoria) {
  const fim = serie.at(-1), anterior = serie.at(-2);
  const delta = fim.pct == null || anterior.pct == null ? null : fim.pct-anterior.pct;
  const rotulo = delta==null ? "Sem comparação mensal" : delta===0 ? "Sem alteração" :
    (delta>0 ? "+" : "−")+Math.abs(delta)+" p.p. face ao mês anterior";
  const legenda = !comAuditoria ? "Cálculo com o efetivo e as manobras aplicáveis hoje. Os meses anteriores são estimativas." :
    serie.some(x => x.estimado) ? "Histórico parcial. O asterisco identifica os meses estimados." : "Composição reconstruída com base na auditoria.";
  return `<div class="ip-evolucao">
    <strong>${percentagem(fim.pct)}</strong><span>${rotulo}</span>
    </div>
    <p class="ip-nota">Prontidão no fim de cada mês e hoje. O traço indica ausência de elegíveis.</p>
    <ol class="ip-grafico">${serie.map(x => {
      const etiqueta = meses[Number(x.data.slice(5,7))-1]+"/"+x.data.slice(2,4);
      const alt = formatDate(x.data)+" · "+percentagem(x.pct)+" · "+plural(x.elegiveis,"elegível","elegíveis");
      return `<li title="${alt}" aria-label="${alt}"><b>${percentagem(x.pct)}</b><div><i style="height:${x.pct ?? 0}%"></i></div><small>${etiqueta}${comAuditoria && x.estimado ? "*" : ""}</small></li>`;
    }).join("")}</ol>
    <p class="ip-nota">${legenda}</p>`;
}

// Um painel só retém os dados da sessão e do conjunto que lhe deu origem.
export function montarPainel(node, {pessoas, manobras, estado, ref=hoje(), titulo, individual=false,
  cursosVisiveis=false, comAuditoria=false, turno=null, obterEvolucao=null, obterFrequencias=null, soTele=false}) {
  if (!node) return;
  const cordas = manobras.filter(m => !isSpecialMove(m));
  const tele = manobras.filter(isSpecialMove);
  const elegivel = grupo => p => (interno(p) || soTele && p.ativo && p.role==="externo") && grupo.some(m=>aplicavel(p,m));
  const temCordas = elegivel(cordas), temTele = elegivel(tele);
  const lista = soTele ? [] : prioridades(pessoas,manobras,estado,ref);
  const datas = cursosVisiveis ? prazos(pessoas,ref) : [];
  const opcoes = [];
  if (!soTele && (pessoas.some(temCordas) || !pessoas.some(temTele))) opcoes.push(["treinos","Prioridades"]);
  if (soTele || pessoas.some(temTele)) opcoes.push(["posicoes","Teleférico"]);
  if (cursosVisiveis) opcoes.push(["cursos","Cursos"]);
  if (obterEvolucao) opcoes.push(["evolucao","Evolução"]);
  const filtro = !individual && pessoas.length>1;
  const membros = [...pessoas].sort((a,b)=>String(a.numero_operacional).localeCompare(String(b.numero_operacional),"pt",{numeric:true}));
  node.innerHTML = `<details class="ip">
    <summary>
      <span class="ip-icone" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14v16H5zM8 9l1.5 1.5L12 8m-4 7 1.5 1.5L12 14m2-5h2m-2 6h2"/></svg></span>
      <span class="ip-resumo"></span><span class="ip-seta" aria-hidden="true"></span>
    </summary>
    <div class="ip-conteudo">
      ${opcoes.length > 1 ? `<div class="ip-opcoes" role="group" aria-label="Análise da instrução">
        ${opcoes.map(([id,nome])=>`<button type="button" data-vista="${id}">${nome}</button>`).join("")}
      </div>` : ""}
      ${filtro ? `<select aria-label="Operacional a analisar" class="ip-pessoa"><option value="">Todos os operacionais (${pessoas.length})</option>${membros.map(p=>`<option value="${esc(p.id)}">${idPessoa(p)}</option>`).join("")}</select>` : ""}
      <div class="ip-saida" aria-live="polite"></div>
    </div>
  </details>`;
  const painel = node.firstElementChild, saida=painel.querySelector(".ip-saida");
  const escolha = painel.querySelector(".ip-pessoa");
  let vista=opcoes[0][0], limite=6, versao=0;
  let historico, contagens;
  function atualizarResumo(grupo,itens,cursosGrupo,unico) {
    const avisos = cursosGrupo.filter(x => x.grupo!=="valido");
    const destaque = avisos[0];
    const aviso = destaque ? `<span class="ip-aviso">${unico ? "" : idPessoa(destaque.p)+" · "}${destaque.tipo.toUpperCase()} · ${prazoTexto(destaque)}${avisos.length>1 ? " (+"+(avisos.length-1)+")" : ""}</span>` : "";
    const haCordas = !soTele && grupo.some(temCordas);
    const nTele = grupo.filter(temTele).length;
    const total = new Set(itens.map(x=>x.p.id)).size;
    const nota = !haCordas || (vista==="posicoes" && nTele) ? (nTele ? "Teleférico · "+(unico ? "Posições 1, 2, T e VE" : plural(nTele,"operacional","operacionais")) : "Sem elegíveis") :
      !itens.length ? "Cordas · Todas as manobras a verde" :
      unico ? "Cordas · "+esc(itens[0].nome)+" · "+(itens[0].data ? itens[0].dias+" dias" : "Sem registo") :
      "Cordas · "+plural(total,"operacional","operacionais")+" · "+plural(itens.length,"prioridade","prioridades");
    const nome = unico && !individual ? idPessoa(grupo[0]) : esc(titulo);
    painel.querySelector(".ip-resumo").innerHTML = `<strong>${nome}</strong><small>${nota}</small>${aviso}`;
    const botao = painel.querySelector('[data-vista="cursos"]');
    if (botao) botao.textContent = avisos.length ? "Cursos (" + avisos.length + ")" : "Cursos";
    return {haCordas,nTele};
  }
  atualizarResumo(pessoas,lista,datas,individual);
  async function mostrar() {
    const pedido = ++versao;
    const atual = () => pedido===versao && painel.isConnected && painel.open;
    const id = escolha?.value;
    const corresponde = x => !id || String(x.p.id)===id;
    const grupo = id ? pessoas.filter(p=>String(p.id)===id) : pessoas;
    const unico = individual || !!id;
    const pessoa = unico ? grupo[0]?.id : null;
    const itens = lista.filter(corresponde), cursosGrupo = datas.filter(corresponde);
    const {haCordas,nTele} = atualizarResumo(grupo,itens,cursosGrupo,unico);
    if (vista==="treinos" && !haCordas && nTele) vista="posicoes";
    if (vista==="posicoes" && !nTele && haCordas) vista="treinos";
    painel.querySelectorAll("button[data-vista]").forEach(b=>{
      b.disabled = b.dataset.vista==="treinos" ? !haCordas : b.dataset.vista==="posicoes" && !nTele;
      b.setAttribute("aria-pressed",String(b.dataset.vista===vista));
    });
    if (vista==="treinos") {
      saida.innerHTML = haCordas ? treinos(itens,unico,limite,node.id==="planoMeu" || node.id==="planoEquipa") : vazio("Sem operacionais elegíveis para resgate com cordas.");
    } else if (vista==="cursos") {
      saida.innerHTML = cursos(cursosGrupo,unico,limite);
    } else if (vista==="posicoes") {
      const dados = cobertura(grupo,manobras,estado,ref,soTele);
      saida.innerHTML = posicoes(dados,ref);
      if (!dados.length || !obterFrequencias) return;
      saida.insertAdjacentHTML("beforeend",'<div class="ip-frequencias">A contar registos…</div>');
      const box = saida.lastElementChild;
      try {
        contagens ||= obterFrequencias();
        const calcular = await contagens;
        if (!atual()) return;
        const freq = calcular(grupo);
        const menor = Math.min(...freq);
        const empatadas = freq.map((v,i)=> v===menor ? nomePosicao(i+1) : null).filter(Boolean);
        const desc = empatadas.length===4 ? "Frequência igual nas quatro posições." :
          "Menos registos em "+empatadas.join(", ")+".";
        box.innerHTML = `<strong>Registos nos últimos ${JANELA} dias</strong>
          <div>${freq.map((v,i)=>`<span>${nomePosicao(i+1)} <b>${v}</b></span>`).join("")}</div>${desc}`;
      } catch {
        contagens=null;
        if (atual()) box.innerHTML = falha("Contagens");
      }
    } else if (vista==="evolucao" && obterEvolucao) {
      saida.innerHTML = vazio("A consultar o histórico…");
      try {
        historico ||= obterEvolucao();
        const dados = await historico;
        if (!atual()) return;
        const serie = evolucao({ ...dados, ref, pessoas:grupo, manobras, turno:pessoa==null ? turno : null, pessoa });
        saida.innerHTML = grafico(serie,comAuditoria);
      } catch {
        historico=null;
        if (atual()) saida.innerHTML = falha("Dados de evolução");
      }
    }
  }
  const falha = nome => `<p role="alert">${nome} indisponíveis.</p><button class="ip-mais" type="button" data-repetir>Tentar novamente</button>`;
  painel.addEventListener("toggle",()=>{ if (painel.open) mostrar(); else versao++; });
  escolha?.addEventListener("change",()=>{limite=6; mostrar();});
  painel.addEventListener("click",e=>{
    const b=e.target.closest("button");
    if (!b) return;
    if (b.dataset.vista) {vista=b.dataset.vista; limite=6;}
    else if (b.hasAttribute("data-mais")) limite+=12;
    else if (!b.hasAttribute("data-repetir")) return;
    mostrar();
  });
}
