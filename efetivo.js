import {hoje, validadeCurso} from "./datas.js";
import {formatDate} from "./utils.js";
import {emCordas, emRT, interno, media, teleferico} from "./prontidao.js";

export const companhias=Object.freeze(["CID","1.ª Comp.","2.ª Comp.","3.ª Comp.","4.ª Comp.","5.ª Comp.","6.ª Comp.","CCGMO","Escola (ERSBL)"]);
export const tipos=["ru","ra","rt"];
export const estados={pendente:"Por encaminhar",proposto:"Proposto",agendado:"Agendado",concluido:"Concluído",nao_realizado:"Não realizado"};
export const prazosCurso={caducado:"Caducados",proximo:"Até 90 dias",planear:"91 a 180 dias",sem:"Sem data",valido:"Mais de 180 dias"};
// Antes da migração, a existência de uma data era a única informação disponível.
export const possui=(p,t)=>p.qualificacoes?.includes(t) ?? !!p["curso_"+t];
// Diretório de gestão do turno: a filiação, ao contrário da prontidão,
// não depende da escolha das equipas. Manter também membros por confirmar.
export const membroTurno=p=>p.ativo && p.turno_id!=null &&
 ["operacional","chefe_turno"].includes(p.role) &&
 (tipos.some(t=>possui(p,t)) || emCordas(p) || emRT(p));
export const segue=(p,t)=>possui(p,t) && !(t==="ru" && possui(p,"ra")) && (p.acompanhamento?.includes(t)??true);
export const origem=p=>p.role==="externo" ? p.companhia || "Externa" : "CID";
export const turnoDe=p=>p.role==="externo" ? p.turno_origem||"" : p.turno_id?"T"+p.turno_id:"";
export const modalidades=p=>emCordas(p)?(emRT(p)?"Cordas e teleférico":"Cordas"):emRT(p)?"Só teleférico":"Sem equipa";
export const normalizar=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
export const dispositivo=(pessoas,estado,ref=hoje())=>{
 const grupo=pessoas.filter(p=>p.ativo && (interno(p)||p.role==="externo") && emRT(p));
 const valor=media(grupo.map(p=>teleferico(p.id,estado.telePosData,ref).valor));
 return {grupo,valor,pct:valor==null?null:Math.round(valor),elegiveis:grupo.length,externos:grupo.filter(p=>p.role==="externo").length};
};

export function situacao(p,t,ref=hoje()) {
 const data=p["curso_"+t], fim=validadeCurso(data,ref).fim;
 const dias=fim?Math.round((Date.parse(fim)-Date.parse(ref))/86400000):null;
 const prazo=dias==null?"sem":dias<0?"caducado":dias<=90?"proximo":dias<=180?"planear":"valido";
 const proc=p.processos?.[t]||{};
 const estado=proc.estado==="concluido" && prazo!=="valido" ? "pendente" : proc.estado||"pendente";
 return {p,t,data,fim,dias,prazo,estado,prevista:proc.prevista,conclusao:proc.data,chave:p.id+"_"+t};
}

export function avisos(p,ref=hoje()) {
 const lista=[];
 if (emCordas(p) && !possui(p,"ru") && !possui(p,"ra")) lista.push("RU ou RA por confirmar");
 if (emRT(p) && !possui(p,"rt")) lista.push("RT por confirmar");
 if ((possui(p,"ra")||possui(p,"rt")) && !p.curso_ru) lista.push("RU inicial sem data");
 for (const t of tipos) {
   if (!possui(p,t) || t==="ru" && possui(p,"ra")) continue;
   const {prazo}=situacao(p,t,ref);
   if (prazo==="sem") lista.push(t.toUpperCase()+" sem data");
   if (prazo==="caducado") lista.push(t.toUpperCase()+" caducado");
 }
 return lista;
}

export function planoCursos(pessoas,ref=hoje()) {
 return pessoas.filter(p=>p.ativo && p.role!=="chefe_cordas").flatMap(p=>tipos.filter(t=>segue(p,t)).map(t=>situacao(p,t,ref)))
 .sort((a,b)=>(a.fim||"9999").localeCompare(b.fim||"9999") || Number(a.p.numero_operacional)-Number(b.p.numero_operacional) || a.t.localeCompare(b.t));
}
export function trimestres(linhas,ano) {
 const lista=Array.from({length:4},()=>({ru:0,ra:0,rt:0,total:0}));
 for(const x of linhas) if(x.fim?.slice(0,4)===String(ano)) {
   const grupo=lista[Math.floor((Number(x.fim.slice(5,7))-1)/3)];
   grupo[x.t]++;grupo.total++;
 }
 return lista;
}
export function proposta(linhas,nome) {
 return [["Matrícula","N.º","Nome","Companhia","Quartel","Turno","Curso","Data do curso","Válido até","Processo","Agendamento"],
 ...linhas.map(x=>[x.p.matricula,x.p.numero_operacional,nome(x.p),origem(x.p),x.p.quartel||"",turnoDe(x.p),x.t.toUpperCase(),
   x.data?formatDate(x.data):"",x.fim?formatDate(x.fim):"Sem data",estados[x.estado],x.prevista?formatDate(x.prevista):""])];
}
export function csvProposta(linhas) {
 const campo=v=>{
   const texto=String(v??"");
   return '"'+(/^[\s]*[=@+\-]/.test(texto)?"'":"")+texto.replaceAll('"','""')+'"';
 };
 return "\uFEFF"+linhas.map(r=>r.map(campo).join(";")).join("\r\n");
}
