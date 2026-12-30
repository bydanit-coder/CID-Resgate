import { escape as esc, formatDate as data } from "./utils.js";
import { corIndice, percentagem as pct } from "./prontidao.js";
import { nomePosicao } from "./instrucao.js";

const paleta=["var(--blue)","var(--green)","var(--yellow)","var(--red)"];
const indicador=v=>`<span class="ra-pct" data-cor="${corIndice(v)}">${pct(v)}</span>`;
const tabela=(cols,linhas,id="")=>`<table class="indices" data-quadro="${id}">
  <thead><tr>${cols.map(c=>`<th scope="col">${c}</th>`).join("")}</tr></thead>
  <tbody>${linhas.map(([titulo,...dados])=>`<tr><th scope="row">${titulo}</th>${dados.map(d=>`<td>${d}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const secao=(titulo,conteudo,nota="")=>`<section class="ra-bloco"><h3>${titulo}</h3>${nota?`<p>${nota}</p>`:""}${conteudo}</section>`;
const quadros=(r,campo)=>tabela(["Turno","Índice","Elegíveis","V","A","R","P"],r.per.map(l=>{
  const m=l[campo];
  return [esc(l.t.nome),indicador(m.valor),m.elegiveis,...["g","y","r","k"].map(c=>m.varp[c])];
}),campo);

function tendencia(r,intervalo,turno) {
  const cortes=intervalo.cortes;
  const linhas=[{name:turno||"Companhia",values:r.evolucao.map(c=>c.pct),color:"var(--ink)"}];
  if (!turno) linhas.push(...r.series.map((s,i)=>({...s,color:paleta[i%paleta.length]})));
  if (!linhas.some(l=>l.values.some(v=>v!=null))) return "<p>Sem elegíveis nas datas de corte.</p>";
  const x=i=>36+478*i/(cortes.length-1), y=v=>140-1.22*v;
  const f=(i,v)=>x(i)+" "+y(v);
  const tracos=linhas.map((l,k)=>{
    let d="",pontos="";
    l.values.forEach((v,i)=>{
      if(v==null) return;
      d+=(l.values[i-1]==null?"M":"L")+f(i,v);
      pontos+=`<circle cx="${x(i)}" cy="${y(v)}" r="${k?2.6:3.9}" fill="${l.color}"><title>${esc(l.name)} · ${cortes[i].label} · ${pct(v)}</title></circle>`;
    });
    return `<path d="${d}" stroke="${l.color}" stroke-width="${k?2:3}" ${k?'stroke-dasharray="6 3"':""} fill="none"/>${pontos}`;
  }).reverse().join("");
  const grelha=[0,25,50,75,100].map(v=>`<path stroke="var(--line)" d="M33 ${y(v)}H519"/><text x="27" y="${y(v)+4}" text-anchor="end">${v}</text>`).join("");
  const eixo=cortes.map((c,i)=>cortes.length<6||!i||i%2===1&&i>1?`<text x="${x(i)}" y="163" text-anchor="middle">${c.label}</text>`:"").join("");
  return `<div class="ra-grafico"><svg viewBox="0 0 542 172" role="img" aria-label="Prontidão em percentagem por data de fecho. Valores na tabela de evolução.">
    <g fill="var(--sub)" font-size="13">${grelha}${eixo}</g>${tracos}</svg>
    <div class="ra-legenda">${linhas.map(l=>`<span><i style="background:${l.color}"></i>${esc(l.name)}</span>`).join("")}</div></div>
    <details class="ra-pormenor"><summary>Consultar valores por data</summary>
      ${tabela(["Data",...linhas.map(l=>esc(l.name))],cortes.map((c,i)=>[data(c.key)+(r.evolucao[i].estimado?" *":""),...linhas.map(l=>pct(l.values[i]))]))}
    </details>`;
}

export function apresentarRelatorio(r,intervalo,referencia,chefe,turno="") {
  const {inicio,fim}=intervalo;
  const titulo=turno||"Companhia", anterior=r.evolucao.at(-2);
  const dif=r.geral.pct!=null && anterior?.pct!=null?r.geral.pct-anterior.pct:null;
  const variacao=r.geral.pct==null?"Sem elegíveis no fecho":dif==null?"Sem período anterior comparável":
    `${dif===0?"Sem variação":(dif>0?"+":"")+dif+" p.p."} face a ${data(anterior.key)}${anterior.estimado?" *":""}`;
  const kpi=(l,v)=>`<div><strong>${v}</strong><small>${l}</small></div>`;
  const numero=p=>`N.º ${esc(p.numero_operacional||"—")} · ${esc(r.per.find(l=>l.t.id===p.turno_id)?.t.nome||"T"+p.turno_id)}`;
  const lista=(arr,fn)=>`<div class="ra-lista">${arr.map(x=>`<span>${fn(x)}</span>`).join("")}</div>`;
  const atividade=r.atividade.map(t=>[esc(t.nome),t.dias,t.participantes,t.n]);
  if(!turno) atividade.push(["Companhia",r.atividadeTotal.dias,r.atividadeTotal.participantes,r.totalAct]);
  const abertura=`<header class="ra-capa"><div><b>Prontidão e instrução · ${esc(titulo)}</b><span>${data(inicio)} a ${data(fim)}</span></div>
     <small>Emitido em ${data(referencia)} · ${esc(chefe)}</small></header>
    <div class="indicadores">${kpi("Prontidão",pct(r.geral.valor))}${kpi("Elegíveis",r.geral.elegiveis)}${kpi("Registos",r.totalAct)}${kpi("Teleférico",pct(r.rt.valor))}</div>
    <p class="ra-variacao">${variacao} · Cordas ${pct(r.rc.valor)} · ${r.geral.total?pct(100*r.geral.g/r.geral.total)+" das avaliações a verde":"Sem avaliações"}</p>
    ${r.estimado?`<p class="nota-historico">* Histórico parcial. Há estimativas ${[r.fechoEstimado?"na prontidão de fecho":"",r.atividadeEstimada?"na atividade":"",r.evolucao.some(x=>x.estimado)?"na evolução":""].filter(Boolean).join(" e ")}. Nos dias sem histórico completo usámos a informação disponível.</p>`:""}`;
  const alertas=[
    secao("Prontidão inferior a 50% · "+r.risco.length,
      r.risco.length?lista(r.risco,x=>numero(x.p)+" "+indicador(x.valor)):"<p>Sem casos no fecho.</p>"),
    secao("Sem treino no período · "+r.semTreino.length,
      r.semTreino.length?lista(r.semTreino,numero):"<p>Sem casos no fecho.</p>",
      "Elegíveis no fecho sem registos neste período"+(turno?" neste turno.":" na Companhia.")),
    secao("Validade dos cursos · "+r.cursos.length,
      r.cursos.length?tabela(["Operacional","Curso","Válido até","Estado"],r.cursos.map(x=>[numero(x.p),x.tipo,data(x.fim),
        x.caducado?'<span class="ra-atraso">Caducado</span>':x.fim===fim?"Último dia":"A renovar"])):"<p>Sem prazos a assinalar.</p>",
      `Cursos com data conhecida já caducados ou a terminar até ${data(r.ate)} (90 dias após o fecho). O RA substitui o RU nesta lista.`)
  ].join("");
  const atividadeHtml=secao("Atividade no período",tabela(["Âmbito","Dias","Participantes","Registos"],atividade,"atividade")+
    `<small>Cada posição conta uma vez no turno do dia do treino. Os dias e os participantes contam uma única vez por linha. Só entram registos existentes na emissão.</small>
    ${r.semVinculo?`<p>Registos sem vínculo identificável na Companhia, excluídos da atividade · ${r.semVinculo}</p>`:""}`);
  const manobras=secao("Resgate com cordas · "+pct(r.rc.valor),
    quadros(r,"rc")+
    `<h4>Manobras por número de operacionais a vermelho ou preto</h4>${r.manobras.length?tabela(["Manobra","Índice","R + P","Sem registo"],r.manobras.map(x=>[esc(x.m.nome),indicador(x.valor),x.n?x.bad+" / "+x.n:"—",x.n?x.sem:"—"]),"cordas"):"<p>Sem manobras ativas.</p>"}
    <small>R + P mostra os casos a vermelho ou preto sobre os elegíveis. Inclui quem nunca registou a manobra até ao fecho.</small>`);
  const posicoes=secao("Teleférico · "+pct(r.rt.valor),quadros(r,"rt")+
    (r.rt.elegiveis?`<h4>Prática por posição</h4>${tabela(["Posição","Com registo","≥ 6 meses","Sem registo"],r.posicoesRT.map(x=>[nomePosicao(x.n),x.total-x.sem.length,x.antigas,x.sem.length]),"posicoes")}
      <small>A posição 1 vale 50%. As posições 2, T e VE dividem o restante. A coluna de antiguidade conta apenas as últimas práticas com seis ou mais meses completos.</small>`:"<p>Sem elegíveis para Teleférico.</p>"));
  return `<article class="relatorio" data-inicio="${inicio}" data-fim="${fim}">${abertura}<div class="ra-dupla">
    ${secao("Prontidão por turno",quadros(r,"m")+`<small>V, A, R e P indicam operacionais a verde, amarelo, vermelho e preto. Cada elegível tem o mesmo peso. Externos excluídos. O traço indica ausência de elegíveis.</small>`)}
    ${atividadeHtml}</div>${secao("Evolução · "+(intervalo.cortes.length===12?"12 meses":"5 anos"),tendencia(r,intervalo,turno))}
    <div class="ra-acompanhamento">${alertas}</div>${manobras}${posicoes}
    <section class="ra-bloco ra-observacoes"><h3>Observações</h3><div></div><p>O Chefe das Cordas</p></section></article>`;
}
