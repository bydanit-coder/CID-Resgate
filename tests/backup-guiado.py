"""Após publicar.mjs e backup-guiado.cjs. Usar CID_FICTICIA produzido apenas pelo teste local."""
import base64, hashlib, json, os, tempfile, zipfile, mimetypes
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]
src=base/'dist'
dados=Path(os.environ['CID_FICTICIA']).read_text()
assert 'ensaio.1@cm-lisboa.pt' in dados and json.loads(dados)['contagens']['public.profiles']==4
mock=(base/'tests/supabase-ficticio.js').read_text().replace('export function createClient','function createClient')
mock="(()=>{"+mock+"""
window.supabase={createClient:()=>{
  const db=createClient(),run=db.rpc;
  db.rpc=(n,...args)=>n!=='cid_copia_guiada'?run(n,...args):{abortSignal:async()=>{
    calls.push([n]);return window.failed?{error:true}:{data:{conteudo:window.ficticia}};
  }};
  return db;
}};
})();"""
frase='exemplo local só para o ensaio'
errs=[]
def site(route):
 u=urlparse(route.request.url)
 if u.netloc!='cid.test': return route.abort()
 if u.path.endswith('/supabase.js'): return route.fulfill(body=mock,content_type='text/javascript')
 if u.path=='/supabase-config.js':
  return route.fulfill(body="window.SB_URL='https://aaaaaaaaaaaaaaaaaaaa.supabase.co';window.SB_KEY='sb_publishable_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';",content_type='text/javascript')
 f=src/u.path.lstrip('/')
 if src not in f.resolve().parents or not f.is_file():return route.fulfill(status=404,body='missing')
 route.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'text/plain')
def descarregar(p,sel):
 with p.expect_download(timeout=25000) as dl:p.click(sel)
 arq=tmp/dl.value.suggested_filename
 dl.value.save_as(arq)
 return arq
def iniciar(p):
 p.fill('#bkFrase',frase);p.fill('#bkRepetir',frase);p.click('#bkGuiado')
 p.fill('#passModalInput','acesso-de-teste')
with tempfile.TemporaryDirectory() as d,sync_playwright() as pw:
 tmp=Path(d)
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'))
 for role,w in [('operacional',390),('chefe_turno',390),('chefe_cordas',320),('chefe_cordas',1280)]:
  p=browser.new_page(viewport={'width':w,'height':900},color_scheme='dark' if w<500 else 'light',service_workers='block',locale='pt-PT')
  p.set_default_timeout(10000);p.route('**/*',site);p.on('pageerror',lambda e:errs.append(str(e)))
  p.goto('https://cid.test/index.html?r='+role);p.wait_for_selector('#app:visible,.tab:visible')
  if role!='chefe_cordas':
   assert not p.locator('#ct-au').is_visible() and not p.locator('#bkGuiado').count()
   p.close();continue
  p.click('#ct-au');p.wait_for_selector('#bkGuiado')
  assert p.locator('.bk-painel button').all_text_contents()==['Criar backup cifrado']
  assert not p.locator('.bk-painel details').count()
  p.click('[data-ra-ir="bkTitulo"]')
  assert p.locator('#bkTitulo').evaluate('e=>document.activeElement===e')
  assert p.locator('.bk-painel').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
  if os.getenv('CID_PREVIA'):p.locator('.bk-painel').screenshot(path=os.environ['CID_PREVIA']+str(w)+'.png')
  p.click('#bkGuiado');assert '16' in p.inner_text('#bkEstado')
  p.fill('#bkFrase',frase);p.click('#bkGuiado');assert 'diferentes' in p.inner_text('#bkEstado')
  iniciar(p);p.fill('#passModalInput',frase);p.click('#passModalConfirm')
  assert not p.evaluate("calls.some(c=>c[0]==='cid_copia_guiada')")
  if w==320:p.close();continue
  p.evaluate("failed='rede'");iniciar(p);p.click('#passModalConfirm')
  p.wait_for_selector('#bkEstado.bk-erro');assert 'Nenhum ZIP' in p.inner_text('#bkEstado')
  p.evaluate("d=>{failed='';window.ficticia=d}",dados)
  iniciar(p)
  arq=descarregar(p,'#passModalConfirm')
  assert 'verificado' in p.inner_text('#bkEstado')
  assert p.input_value('#bkFrase')==p.input_value('#bkRepetir')==''
  assert b'ensaio.1@' not in arq.read_bytes() and frase.encode() not in arq.read_bytes()
  with zipfile.ZipFile(arq) as z:
   assert z.testzip() is None
   for f,h in json.loads(z.read('Manifesto.json'))['sha256_base64'].items():
    assert base64.b64encode(hashlib.sha256(z.read(f)).digest()).decode()==h
   z.extractall(tmp)
  p.close()
 print('OK · publicação, perfis, 320/1280 px, frase, falha de rede, ZIP e manifesto')
 p=browser.new_page(service_workers='block',accept_downloads=True)
 p.set_default_timeout(10000)
 p.on('pageerror',lambda e:errs.append(str(e)))
 p.on('console',lambda msg:print(msg.text[:240]) if msg.type=='error' else None)
 p.context.set_offline(True)
 p.goto((tmp/'Abrir.html').as_uri())
 p.set_input_files('#ficheiro',tmp/'Copia.cid')
 p.fill('#frase','outra frase errada');p.click('#abrir')
 p.wait_for_selector('#erro:not(:empty)');assert not p.is_visible('#painel')
 p.set_input_files('#ficheiro',tmp/'Copia.cid')
 p.fill('#frase',frase);p.click('#abrir');p.wait_for_selector('#painel')
 assert '1001' in p.inner_text('#totais')
 p.locator('summary').first.click()
 p.click('#sql');assert 'Chefe' in p.inner_text('#erroSql')
 for i,c in enumerate(p.locator('#contas input').all()):
  novo=10+int(c.get_attribute('data-antiga')[-3:])
  c.fill('10000000-0000-4000-8000-%012d'%novo)
 sql=descarregar(p,'#sql')
 assert sql.read_text().strip().endswith('commit;')
 if os.getenv('CID_SQL_TESTE'):Path(os.environ['CID_SQL_TESTE']).write_bytes(sql.read_bytes())
 p.locator('summary').last.click()
 p.fill('#url','https://bbbbbbbbbbbbbbbbbbbb.supabase.co');p.fill('#chave','sb_secret_teste')
 p.click('#site');assert 'pública' in p.inner_text('#erroApp')
 p.fill('#chave','sb_publishable_bbbbbbbbbbbbbbbbbbbbbbb')
 for sel in ['#site','#fonte']:
  with zipfile.ZipFile(descarregar(p,sel)) as z:
   assert z.testzip() is None and b'bbbbbbbb' in z.read('supabase-config.js')
   if sel=='#site':
    assert set(z.namelist())=={f.relative_to(src).as_posix() for f in src.rglob('*') if f.is_file()}
    for n in z.namelist():
     if n!='supabase-config.js':assert (src/n).read_bytes()==z.read(n),n
   else:
    assert 'publicar.mjs' in z.namelist() and 'db/backup-guiado.sql' in z.namelist()
   for n in z.namelist():
    assert b'ensaio.1@' not in z.read(n) and (base/'supabase-config.js').read_bytes().split(b'//')[1].split(b'.')[0] not in z.read(n)
 p.click('#fechar');assert not p.locator('#contas input').count()
 assert not errs,errs
 print('OK · leitor offline, SQL, código e reconstrução integral da pasta de publicação')
 browser.close()
