"""Empacota a interface de relatórios com fonte fictícia, sem configuração Supabase."""
from pathlib import Path
import base64,json,re,sys
root=Path(__file__).resolve().parents[1]
def read(n):return (root/n).read_text()
def url(kind,s):return 'data:'+kind+';base64,'+base64.b64encode(s.encode()).decode()
logo=url("image/svg+xml",read("icons/resgate.svg"))
deps={}
for nome in "datas utils prontidao efetivo balanco relatorios emissao".split():
 s=read(nome+'.js').replace('./icons/resgate.svg',logo)
 s=re.sub(r'from "\./(\w+)\.js"',r'from "cid-\1"',s)
 deps['cid-'+nome]=url('text/javascript',s)
modelo="""<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CID-Resgate · Instrução e prontidão</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data:">
<style>"""+read('cid.css')+read('relatorios.css')+read('balanco.css')+"""
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,sans-serif}
.demo-cab{background:#0e2a47;color:white;border-bottom:3px solid #ec233f}
.demo-cab>div,#au{max-width:970px;margin:auto;padding:16px}
.demo-cab>div{display:flex;align-items:center;gap:12px}
.demo-cab button{margin-left:auto;background:#254765;color:white}
.demo-cab b,.demo-cab span{display:block}
.demo-cab span{color:#dfeafa;font-size:13px}
h1{font-size:clamp(22px,4vw,30px);letter-spacing:-.04em;margin:8px 0}
.intro{color:var(--sub);margin:0 0 16px}
.surface{background:var(--tile);border:1px solid var(--line);border-radius:14px}
button,input,select{font:inherit;border:1px solid var(--line-dark);color:var(--ink);background:var(--soft);border-radius:9px;min-height:44px}
button{font-size:14px;padding:8px 14px;cursor:pointer;font-weight:650}
button.primary{background:var(--action);color:white;border-color:transparent}
.demo-pill{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
.demo-pill button{font-size:13px;min-height:40px}
.demo-pill button[aria-pressed=true]{color:var(--blue);background:var(--blue-soft);border-color:var(--blue)}
.demo-foot{padding:10px 0;color:var(--sub);font-size:13px;margin:0}
#demoPrint{background:#165988;color:#fff}
#rpOut>.rp-doc{max-width:890px}
[hidden],#printArea{display:none!important}
@media print{body>*{display:none!important}body>#printArea{display:block!important}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}@page{size:A4;margin:15mm}}
</style>
<script type="importmap">"""+json.dumps({'imports':deps})+"""</script>
</head><body>
<div class="demo-cab"><div><img src='"""+logo+"""' alt="" width="50" height="50"><div><b>CID-Resgate</b><span>Ensaio · Dados fictícios</span></div><button id="theme" type="button">Tema escuro</button></div></div>
<main id="au"><h1>Instrução e prontidão</h1>
<p class="intro">Relatórios para a chefia · 2026</p>
<div class="surface ra-rel">
<div class="ra-periodo" style="margin-top:0">
<label>Período<select id="rpMode"><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label>
<label id="month">Mês<select id="rpMonth"></select></label>
<label id="year" hidden>Ano<select><option>2026</option></select></label>
<label>Âmbito<select id="rpTurno"><option value="0">Companhia</option><option value="1">Turno 1</option><option value="2">Turno 2</option><option value="3">Turno 3</option><option value="4">Turno 4</option></select></label>
<button id="demoPrint">Imprimir / PDF</button></div>
<div class="demo-pill"><button data-m="12">Dezembro · condicionado</button><button data-m="08">Agosto · suspensão</button><button data-m="07">Julho · sem registos</button><button data-m="ano">Balanço anual</button></div>
<p class="demo-foot">O ensaio funciona sem ligação à app. As emissões e notas ficam apenas nesta janela até a fechares ou recarregares. O PDF omite o detalhe individual.</p></div>
<div id="rpOut"></div></main><div id="printArea"></div>
<script type="module">
import {abrirRelatorio,prepararImpressao} from "cid-emissao";
const $=id=>document.getElementById(id);
const fonte="""+read('tests/ficcao.json')+""".fonte;
const meses="Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro".split(" ");
$("rpMonth").innerHTML=meses.map((m,i)=>'<option value="'+String(i+1).padStart(2,'0')+'">'+m+'</option>').join('');
$("rpMonth").value="12";
const arquivo=new Map();
const hoje="2027-01-01";
const notas={"08":{estado:"suspenso",motivo:"operacional",texto:"O empenhamento do efetivo em missões operacionais impediu a realização da instrução prevista. A retoma foi programada para setembro.",revisao:""},
 "12":{estado:"condicionado",motivo:"operacional",texto:"A resposta operacional reduziu o tempo disponível para instrução na segunda quinzena. Os turnos mantiveram as práticas compatíveis com o serviço.",revisao:""}};
fonte.registos=fonte.registos.filter(x=>!/^2026-0[78]/.test(x[2]));
const chave=(i,a,t)=>[i,a,t].join("/");
const montar=(inicio,anual,turno)=>{
 const fim=anual?"2026-12-31":new Date(Date.UTC(2026,+inicio.slice(5,7),0)).toISOString().slice(0,10);
 const ms=anual?Array.from(arquivo.values()).map(versoes=>versoes.at(-1)).filter(v=>!v.fonte.anual&&v.fonte.turno===turno).map(z=>({mes:z.fonte.inicio,nota:z.nota,versao:z.versao})):[];
 return {...fonte,inicio,fim,anual,turno,meses:ms,registos:fonte.registos.filter(x=>x[2]<=fim),cursos:fonte.cursos.filter(x=>x[2]<=fim),eventos:fonte.eventos.filter(x=>x[0]<=fim)};
};
const inicioAgosto='2026-08-01';
arquivo.set(chave(inicioAgosto,false,0),[{versao:1,nota:notas["08"],fonte:montar(inicioAgosto,false,0),data:"2026-09-01"}]);
async function consultar({p_inicio:i,p_anual:a,p_turno:t,p_versao:v,p_nota:n}){
 const k=chave(i,a,t),ls=arquivo.get(k)||[];
 if(n){ls.push(structuredClone({versao:ls.length+1,nota:n,fonte:montar(i,a,t),data:hoje}));arquivo.set(k,ls)}
 const versao=v<0||n?ls.length:v;
 return {data:{teste:true,versao,total:ls.length,base:"ensaio",data:hoje,hoje,nota:ls.at(-1)?.nota??(!a&&!t?notas[i.slice(5,7)]:null),fonte:montar(i,a,t),...ls[versao-1]}};
}
let passo=0;
async function atualizar(){
 const a=$("rpMode").value==="anual",m=$("rpMonth").value,p=++passo;
 $("month").hidden=a;$("year").hidden=!a;
 document.querySelectorAll("[data-m]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.m===(a?"ano":m)&&!+$("rpTurno").value));
 $("rpOut").replaceChildren();
 await abrirRelatorio($("rpOut"),{p_inicio:"2026-"+(a?"01":m)+"-01",p_anual:a,p_turno:+$("rpTurno").value},consultar,()=>passo===p);
}
for(const t of ["rpMonth","rpMode","rpTurno"])$(t).onchange=atualizar;
document.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{const m=b.dataset.m;$("rpTurno").value="0";$("rpMode").value=m==="ano"?"anual":"mensal";if(m!=="ano")$("rpMonth").value=m;atualizar()});
function tema(escuro){document.documentElement.dataset.theme=escuro?"dark":"light";$("theme").textContent=escuro?"Tema claro":"Tema escuro"}
tema(matchMedia("(prefers-color-scheme: dark)").matches);
$("theme").onclick=()=>tema(document.documentElement.dataset.theme!=="dark");
window.onbeforeprint=()=>prepararImpressao($("rpOut"),$("printArea"));
window.onafterprint=()=>$("printArea").replaceChildren();
$("demoPrint").onclick=()=>window.print();
atualizar();
</script></body></html>"""
Path(sys.argv[1]).write_text(modelo)
