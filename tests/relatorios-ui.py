"""Executar na cópia de ensaio. Interceta todos os pedidos, usa a fonte simulada."""
import os,fitz
from pathlib import Path
src=Path(__file__).with_name('interface.py')
exec(src.read_text().split('with sync_playwright() as pw:')[0])
def check_pdf(blob):
 doc=fitz.open(stream=blob,filetype='pdf')
 assert len(doc)==3,len(doc)
 for i,pg in enumerate(doc):
  s=pg.get_text()
  assert '0'+str(i+1)+' / 03' in s,s[-145:]
  assert 'C01' not in s and '9102' not in s and 'data de acesso' not in s
  assert abs(pg.rect.width-595)<2 and abs(pg.rect.height-842)<2
  for x,y,x1,y1,*_ in pg.get_text('words'):
   assert x>25 and x1<pg.rect.width-22 and y>24 and y1<pg.rect.height-22,(x,y,x1,y1)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'))
 for role in ['operacional','chefe_turno','gestor']:
  p=init(role)
  assert not p.is_visible('#ct-au')
  assert p.evaluate("async()=>!await ui.buildCommandReport('mensal','2026-11',2026,'')")
  assert not p.evaluate("calls.some(c=>c[0]==='cid_relatorio')")
  p.close()
 p=init('chefe_cordas',390);tab(p,'au')
 p.fill('#rpMonth','2026-11')
 p.click('#rpGen')
 p.select_option('#rpEstado','suspenso')
 p.click('#rpEmitir')
 assert 'motivo' in p.inner_text('#rpMsg')
 p.select_option('#rpMotivo','operacional')
 p.fill('#rpTexto','Retoma prevista na primeira oportunidade. <b>Texto literal</b>')
 assert '<b>Texto literal</b>' in p.locator('.rp-contexto').first.inner_text()
 p.click('#rpEmitir');p.wait_for_selector('#rpRecalcular')
 assert p.input_value('#rpArquivo')=='1'
 p.evaluate("tables.registos.push({...tables.registos[1],id:99,realizado_em:'2026-11-07'})")
 p.click('#rpRecalcular')
 assert p.input_value('#rpEstado')=='normal'
 assert '0 → 1' in p.inner_text('.rp-diff')
 p.click('#rpEmitir')
 assert 'motivo' in p.inner_text('#rpMsg')
 p.fill('#rpRevisao','Registo retroativo recebido')
 p.evaluate("failed='cid_relatorio'")
 p.click('#rpEmitir')
 assert 'confirmar' in p.inner_text('#rpMsg')
 p.evaluate("failed=''")
 p.click('#rpEmitir')
 assert p.input_value('#rpArquivo')=='2'
 p.select_option('#rpArquivo','1')
 assert 'Instrução suspensa' in p.locator('.rp-contexto').first.inner_text()
 p.select_option('#rpArquivo','2')
 assert not 'Instrução suspensa' in p.locator('.rp-contexto').first.inner_text()
 p.evaluate("""async()=>{const old=api.db.rpc;api.db.rpc=async(...args)=>{if(args[0]==="cid_relatorio")await new Promise(r=>setTimeout(r,500));return old(...args)}}""")
 p.click('#rpGen')
 p.evaluate("ui.invalidaRelatorio()")
 p.wait_for_timeout(650)
 assert not p.inner_html('#rpOut')
 p.close()
 p=init('chefe_cordas',390);tab(p,'au')
 p.evaluate("""z=>{const old=api.db.rpc;api.db.rpc=async(name,args)=>{
 if(name!=='cid_relatorio')return old(name,args);
 const m=+args.p_inicio.slice(5,7);
 const fim=args.p_anual?'2026-12-31':new Date(Date.UTC(2026,m,0)).toISOString().slice(0,10);
 return {data:{fonte:{...z,inicio:args.p_inicio,fim,anual:args.p_anual,turno:args.p_turno},hoje:'2027-01-01',versao:0,total:0,data:'2027-01-01',teste:true}}
 };window.print=()=>{};}""",json.loads((root/'tests/ficcao.json').read_text())['fonte'])
 for a in ('mensal','anual'):
  p.select_option('#rpMode',a)
  p.click('#rpGen')
  p.wait_for_selector('#rpTexto')
  p.fill('#rpTexto','Nota da chefia. '*14)
  p.evaluate("document.querySelectorAll('.rp-interno').forEach(x=>x.open=true)")
  for width in [320,375,390,768,1280]:
   p.set_viewport_size(dict(width=width,height=890))
   p.wait_for_timeout(145)
   if p.evaluate('document.documentElement.scrollWidth>innerWidth'):
    print(a,width,p.evaluate('''()=>[innerWidth,document.documentElement.scrollWidth,[...document.querySelectorAll("body *")].filter(x=>x.getBoundingClientRect().right>innerWidth && !x.closest("table")).slice(0,20).map(x=>[x.tagName,x.className,x.id,x.getBoundingClientRect().right])]'''))
    p.screenshot(path='../erro-ui.png')
    raise AssertionError(width)
  p.click('#rpPrint')
  assert not p.locator('#printArea details').count()
  check_pdf(p.pdf(prefer_css_page_size=True,print_background=True))
 assert not erros,erros
 browser.close()
 print('OK · Acesso, nota, conflito, gravação, revisão, interrupção, pedido invalidado, detalhe, A4')
