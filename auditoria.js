import { hoje, civil } from "./datas.js";
import { formatDate } from "./utils.js";
import { nomePosicao } from "./instrucao.js";

const hora=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const campos={
  cordas_definido:"Decisão de Cordas registada",equipa_cordas:"Equipa de cordas",equipa_rt:"Dispositivo RT",companhia:"Companhia",qualificacoes:"Qualificações",acompanhamento:"Acompanhamento",matricula:"Matrícula",numero_operacional:"Número",turno_id:"Turno",ativo:"Ativo",role:"Função",gestor:"Gestão",
  curso_ru:"RU",curso_ra:"RA",curso_rt:"RT",so_teleferico:"Só Teleférico",tele_posicao:"Posição",
  quartel:"Quartel",turno_origem:"Turno de origem",veio_cid:"Origem CID",nome:"Nome",
  realizado_em:"Treino",posicao:"Posição",manobra_id:"Manobra",user_id:"Operacional",especial:"Especial",
  tipo:"Curso",data:"Data"
};
const papeis={chefe_turno:"Chefe de turno",chefe_cordas:"Chefe das Cordas",externo:"Externo",operacional:"Operacional"};
const categorias={profiles:"Ficha",registos:"Treino",manobras:"Manobra",turnos:"Turno",
  cursos_historico:"Curso",operacional_manobra:"Atribuição",teleferico_externos:"Externo"};
const operacoes={INSERT:"Criação",UPDATE:"Alteração",DELETE:"Eliminação"};
const identificador=p=>p?.numero_operacional||p?.nome||"—";
const instante=ts=>ts && Number.isFinite(Date.parse(ts))?new Date(ts):null;
const numero=v=>v==null?"":String(v);
const normalizar=v=>numero(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

export function validarIntervalo(inicio,fim,ref=hoje()) {
  if(!civil(inicio)||!civil(fim)) return "Preenche as duas datas.";
  if(inicio>fim) return "A data de início tem de ser anterior ou igual à de fim.";
  if(fim>ref) return "Escolhe uma data de fim até hoje.";
  return "";
}

// Apenas campos operacionais conhecidos podem surgir nos detalhes ou no CSV.
export function prepararAuditoria(hist,treinos,eventos,pessoas) {
  const atuais=new Map(pessoas.map(p=>[String(p.id),p]));
  const perfil=(uid,dia)=>uid==null?null:hist.consultar("profiles",uid,dia);
  const turno=(id,dia)=>id==null?null:hist.consultar("turnos",id,dia);
  const manobra=(id,dia)=>id==null?null:hist.consultar("manobras",id,dia);
  const pessoa=(uid,dia)=>perfil(uid,dia)?.valor||atuais.get(String(uid));
  const autor=(uid,dia)=>uid?identificador(pessoa(uid,dia)):"—";
  const manobras=treinos.map(r=>{
    const d=r.realizado_em, p=perfil(r.user_id,d), m=manobra(r.manobra_id,d);
    const alvo=p?.valor||atuais.get(String(r.user_id)), t=turno(alvo?.turno_id,d);
    const criado=instante(r.criado_em), reg=criado?hoje(criado):"";
    const nome=m?.valor?.nome||manobra(r.manobra_id,hoje())?.valor?.nome||"Manobra desconhecida";
    const num=alvo?.numero_operacional||"—";
    return {id:r.id,data:d,reg,hora:criado?hora.format(criado):"",late:!!reg&&reg>d,
      estimado:!p?.valor||p.estimado||!m?.valor||m.estimado||!!(t&&(!t.valor||t.estimado)),
      num,numeros:[num],uid:r.user_id,turnos:[alvo?.turno_id],turno:t?.valor?.nome||(alvo?.turno_id?"T"+alvo.turno_id:""),
      move:numero(r.manobra_id),nome,por:autor(r.criado_por,reg||d),instante:r.criado_em,
      desc:nome+(r.posicao?" ["+nomePosicao(r.posicao)+"]":""),delId:r.id};
  });
  const alteracoes=eventos.map(a=>{
    const de=a.dados_antigos||{},para=a.dados_novos||{},t=a.tabela;
    const op=String(a.operacao).toUpperCase(),criado=instante(a.criado_em),dia=criado?hoje(criado):"";
    const ficha=t==="profiles", pessoaId=ficha?(a.registo_id||para.id||de.id):(para.user_id||de.user_id);
    const p=ficha?null:perfil(pessoaId,dia), atual=atuais.get(String(pessoaId));
    const alvo=ficha?(a.dados_novos||a.dados_antigos):p?.valor||atual;
    const num=para._pessoa||de._pessoa||para.numero_operacional||de.numero_operacional||alvo?.numero_operacional||"—";
    const idTurno=t==="turnos"?(para.id||de.id):alvo?.turno_id;
    const tr=id=>turno(id,dia)?.valor?.nome||"T"+id;
    const mov=id=>manobra(id,dia)?.valor?.nome||"Manobra desconhecida";
    const valor=(k,v)=>{
      if (Array.isArray(v)) return v.map(t=>String(t).toUpperCase()).join(", ")||"—";
      if(v==null||v==="") return "—";
      if(typeof v==="boolean") return v?"Sim":"Não";
      if(k==="turno_id") return tr(v);
      if(k==="manobra_id") return mov(v);
      if(k==="user_id") return identificador(pessoa(v,dia));
      if(k==="role") return papeis[v]||"Outra";
      if(k==="posicao"||k==="tele_posicao") return nomePosicao(v)||v;
      if(civil(v)) return formatDate(v);
      return String(v);
    };
    const alterado=op==="UPDATE";
    const detalhes=[];
    if (ficha && alterado) for (const t of ["ru","ra","rt"]) {
      const a=de.processos?.[t], b=para.processos?.[t];
      if (JSON.stringify(a)!==JSON.stringify(b)) detalhes.push(t.toUpperCase()+" · "+
        ({agendado:"Agendado",proposto:"Proposto",nao_realizado:"Não realizado",concluido:"Concluído",pendente:"Por encaminhar"}[b?.estado]||"Processo encerrado")+
        (b?.prevista||b?.data?" · "+formatDate(b.prevista||b.data):""));
    }
    for (const [k,legenda] of Object.entries(campos)) {
      if (alterado) {
        if (JSON.stringify(de[k]??null)===JSON.stringify(para[k]??null)) continue;
        detalhes.push(legenda+" · "+valor(k,de[k])+" → "+valor(k,para[k]));
      } else {
        const v=op==="DELETE"?de[k]:para[k];
        if(v==null || ["numero_operacional","turno_id","user_id","manobra_id","nome"].includes(k)) continue;
        detalhes.push(legenda+" · "+valor(k,v));
      }
    }
    if (ficha && alterado && (de.auth_id??null)!==(para.auth_id??null))
      detalhes.push(!para.auth_id ? "Acesso retirado" : de.auth_id ? "Conta substituída" : "Conta associada");
    else if (alterado && de.email!==para.email) detalhes.push("Endereço de e-mail alterado");
    const movId=para.manobra_id||de.manobra_id;
    const objeto=movId?para._manobra||de._manobra||mov(movId):!ficha?para.nome||de.nome:"";
    const inativo=ficha&&alterado&&de.ativo!==false&&para.ativo===false;
    const acao=inativo?"Desativação":ficha&&de.ativo===false&&para.ativo===true?"Reativação":operacoes[op]||"Operação";
    const desc=[acao,categorias[t]||t,objeto].filter(Boolean).join(" · ");
    return {id:a.id,data:dia,reg:"",hora:criado?hora.format(criado):"",instante:a.criado_em,
      por:a.user_numero||(a.user_id?autor(a.user_id,dia):"Sem autor identificado"),num,uid:pessoaId,numeros:[num,de.numero_operacional,para.numero_operacional],
      turnos:[idTurno,de.turno_id,para.turno_id],turno:idTurno?tr(idTurno):"",
      estimado:!!(p && (!p.valor||p.estimado)),desc,detalhes,op,tabela:t,
      curso:t==="cursos_historico" || ficha && ["curso_ru","curso_ra","curso_rt","qualificacoes","acompanhamento","processos"].some(k=>JSON.stringify(de[k]??null)!==JSON.stringify(para[k]??null)),
      reatId:inativo&&atual?.ativo===false?atual.id:null};
  });
  const ordem=(a,b)=>b.data.localeCompare(a.data)||((Date.parse(b.instante)||0)-(Date.parse(a.instante)||0))||
    String(b.id).localeCompare(String(a.id),"pt",{numeric:true});
  return {manobras:manobras.sort(ordem),alteracoes:alteracoes.sort(ordem)};
}

export function filtrarAuditoria(linhas,f) {
  const pesquisa=normalizar(f.num),por=normalizar(f.por);
  return linhas.filter(r=>(!f.turno||r.turnos.some(x=>numero(x)===f.turno))&&
    (!pesquisa||r.numeros.some(x=>normalizar(x).includes(pesquisa)))&&
    (!por||normalizar(r.por).includes(por))&&(!f.move||r.move===f.move)&&
    (!f.tipo||r.op===f.tipo||r.tabela===f.tipo||f.tipo==="late"&&r.late||f.tipo==="cursos"&&r.curso||
      f.tipo==="estimado"&&r.estimado||f.tipo==="reativar"&&r.reatId!=null));
}

export function csvAuditoria(linhas) {
  const campo=v=>{
    let s=numero(v);
    if (/^\s*[=+@-]/.test(s)) s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  const rows=[["Data","Registado","Numero","Turno","Identificação","Descricao","Por","Hora de Lisboa","Detalhes","ID","Data e hora de criação (ISO)"]];
  for(const r of linhas) rows.push([r.data,r.reg,r.num,r.turno,r.estimado?"Estimada":"À data",
    r.desc,r.por,r.hora,r.detalhes?.join(" | "),r.id,r.instante]);
  return "\uFEFF"+rows.map(l=>l.map(campo).join(",")).join("\r\n");
}
