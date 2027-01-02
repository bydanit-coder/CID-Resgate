"""Ensaio local em Chromium. Todos os pedidos são simulados e o envio de e-mails está desligado."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, mimetypes, datetime
from urllib.parse import urlparse
import os
root = Path(__file__).resolve().parents[1]
erros = []
tema_inicial = os.environ.get('CID_TEMA', 'light')

def handle(route):
    u = urlparse(route.request.url)
    if u.netloc == 'cdn.jsdelivr.net':
        return route.fulfill(path=str(root / 'tests' / 'supabase-ficticio.js'), content_type='text/javascript', headers={'access-control-allow-origin': '*'})
    if u.netloc != 'cid.test':
        return route.abort()
    if u.path == '/supabase-config.js':
        return route.fulfill(body="window.SB_URL='https://aaaaaaaaaaaaaaaaaaaa.supabase.co';window.SB_KEY='sb_publishable_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';", content_type='text/javascript')
    f = root / u.path.strip('/')
    if root not in f.resolve().parents or not f.is_file():
        return route.fulfill(status=404, body='missing')
    route.fulfill(path=str(f), content_type=mimetypes.guess_type(str(f))[0] or 'text/plain')

def init(role, w=390, relogio=False, separar=False, toque=False):
    criar = browser.new_context if separar else browser.new_page
    item = criar(has_touch=toque, is_mobile=toque, color_scheme=tema_inicial, viewport={'width': w, 'height': 844}, timezone_id='Europe/Lisbon', locale='pt-PT', service_workers='block', reduced_motion='reduce')
    p = item.new_page() if separar else item
    p.set_default_timeout(8000)
    p.route('**/*', handle)
    p.on('pageerror', lambda e: erros.append((role, str(e))))
    if relogio:
        p.clock.install(time=datetime.datetime(2026, 12, 28, 23, 55, tzinfo=datetime.timezone.utc))
    else:
        p.clock.set_fixed_time(datetime.datetime(2026, 12, 28, 12, 0, tzinfo=datetime.timezone.utc))
    p.goto('https://cid.test/index.html?r=' + role)
    p.wait_for_function("window.calls && calls.some(c=>c[0]==='profiles')")
    p.wait_for_timeout(120)
    p.evaluate("async()=>{window.ui=await import('./ui.js');window.api=await import('./api.js');window.st=(await import('./state.js')).state;window.utils=await import('./utils.js')}")
    print(role, p.locator('.tab:visible').all_text_contents(), p.locator('#am').inner_text() if p.locator('#am').is_visible() else '', p.evaluate('calls.map(v=>v[0])'))
    return p

def tab(p, t):
    p.click('[data-x="' + t + '"]')
    p.wait_for_timeout(120)

def pos(p):
    p.click('#myStatus [data-manobra="2"]')
    p.wait_for_selector('#posModal:visible')

def pwok(p):
    p.fill('#passModalInput', 'TesteFicticio')
    p.click('#passModalConfirm')
    p.wait_for_timeout(130)

def abrir(p, nome):
    caixa = p.locator('#plano' + nome)
    caixa.locator('.ip > summary').click()
    caixa.locator('.ip-saida > *').first.wait_for()
    assert caixa.locator('.ip > summary').evaluate("e => getComputedStyle(e,'::after').display") == 'none'
    return caixa

def vista(caixa, nome):
    caixa.locator('[data-vista="' + nome + '"]').click()

def comparar(caixa, pct):
    vista(caixa, 'evolucao')
    caixa.locator('.ip-grafico').wait_for()
    valores = caixa.locator('.ip-grafico li b').all_text_contents()
    assert valores == ['0%'] * 5 + [pct], valores
    assert '+{}'.format(pct[:-1]) + ' p.p.' in caixa.inner_text()

def companhia(p, measure):
    assert not p.evaluate("calls.some(c=>['registos','auditoria'].includes(c[0]))")
    caixa = abrir(p, 'Companhia')
    assert '3 prioridades' in caixa.inner_text()
    assert caixa.locator('.ip-item strong').all_text_contents() == ['Progressão em corda'] * 3
    assert '9103' in caixa.locator('.ip-item').first.inner_text()
    assert 'Teleférico' not in caixa.locator('.ip-saida').inner_text()
    assert 'posição' not in caixa.locator('.ip-resumo').inner_text()
    measure('prioridades')
    p.evaluate("failed='registos'")
    vista(caixa, 'evolucao')
    caixa.locator('[data-repetir]').wait_for()
    assert not caixa.locator('.ip-grafico').count()
    p.evaluate("failed=''")
    caixa.locator('[data-repetir]').click()
    caixa.locator('.ip-grafico').wait_for()
    assert caixa.locator('.ip-grafico li b').last.inner_text() == '25%'
    assert 'Histórico parcial' in caixa.inner_text()
    measure('evolução')
    vista(caixa, 'posicoes')
    caixa.locator('.ip-frequencias b').first.wait_for()
    assert caixa.locator('.ip-frequencias b').all_text_contents() == ['1', '0', '0', '0']
    assert caixa.locator('.ip-pos summary b').all_text_contents() == ['2', 'T', 'VE', '1']
    caixa.locator('.ip-pos summary').last.click()
    assert '9102' in caixa.locator('.ip-pos').last.inner_text()
    assert '9101' not in caixa.locator('.ip-pos').last.inner_text()
    measure('posições')
    vista(caixa, 'cursos')
    assert 'Cursos (7)' in caixa.inner_text()
    assert 'Até amanhã' in caixa.locator('.ip-item').first.inner_text()
    caixa.locator('.ip-pessoa').select_option('u1')
    assert 'Cursos (2)' in caixa.inner_text() and '3 prioridades' not in caixa.inner_text()
    assert caixa.locator('.ip-selo').all_text_contents() == ['Até amanhã', '36 dias']
    measure('validades')
    comparar(caixa, '75%')
    vista(caixa, 'treinos')
    assert not caixa.locator('.ip-item').count()
    assert 'cordas estão a verde' in caixa.locator('.ip-saida').inner_text()
    caixa.locator('.ip-pessoa').select_option('u3')
    assert caixa.locator('[data-vista="posicoes"]').is_disabled()
    assert caixa.locator('.ip-item strong').all_text_contents()==['Progressão em corda']
    caixa.locator('.ip-pessoa').select_option('')
    assert '3 prioridades' in caixa.inner_text()
    caixa.locator('.ip > summary').click()
    assert p.evaluate('tables.registos.length') == 3

def confirmar_tema(p, tema):
    p.wait_for_function("t => document.documentElement.dataset.theme === t", arg=tema)
    assert p.evaluate("getComputedStyle(document.documentElement).colorScheme") == tema
    escuro = tema == 'dark'
    botao = p.locator('[data-tema]:visible')
    assert botao.get_attribute('aria-label') == ('Ativar modo claro' if escuro else 'Ativar modo escuro')
    assert botao.locator('svg:visible').count() == 1
    assert p.locator('meta[name=theme-color]').get_attribute('content') == ('#0c1218' if escuro else '#0e2a47')

def testar_temas():
    p = init('inativo')
    confirmar_tema(p, tema_inicial)
    p.emulate_media(color_scheme='dark')
    confirmar_tema(p, 'dark')
    p.emulate_media(color_scheme='light')
    confirmar_tema(p, 'light')
    p.fill('#e', 'teste@exemplo.test')
    p.click('#auth [data-tema]')
    confirmar_tema(p, 'dark')
    assert p.input_value('#e') == 'teste@exemplo.test'
    assert p.evaluate("localStorage.getItem('cid-theme')") == 'dark'
    p.reload()
    p.wait_for_selector('#auth [data-tema]')
    confirmar_tema(p, 'dark')
    p.click('#auth [data-automatico]')
    confirmar_tema(p, 'light')
    assert p.evaluate("localStorage.getItem('cid-theme')") is None
    p.close()

    p = init('operacional', separar=True)
    p.emulate_media(color_scheme='light')
    confirmar_tema(p, 'light')
    registos = p.evaluate('JSON.stringify(tables.registos)')
    leituras = p.evaluate('calls.length')
    p.click('#themeBtn')
    confirmar_tema(p, 'dark')
    assert p.locator('.reg-cartao').first.evaluate('el=>getComputedStyle(el).backgroundColor') == 'rgb(21, 34, 49)'
    assert p.evaluate('calls.length') == leituras
    p.reload()
    p.wait_for_selector('#themeBtn')
    confirmar_tema(p, 'dark')
    outro = p.context.new_page()
    outro.route('**/*', handle)
    outro.emulate_media(color_scheme='light')
    outro.goto('https://cid.test/index.html?r=inativo')
    outro.wait_for_selector('#auth [data-tema]')
    confirmar_tema(outro, 'dark')
    p.click('#manualBtn')
    p.click('.modal-overlay:visible [data-automatico]')
    confirmar_tema(outro, 'light')
    outro.close()
    confirmar_tema(p, 'light')
    p.keyboard.press('Escape')
    p.emulate_media(color_scheme='dark')
    confirmar_tema(p, 'dark')
    # A opção local mantém-se utilizável com armazenamento indisponível.
    p.evaluate("""() => {
        const set = Storage.prototype.setItem
        Storage.prototype.setItem = function(k,v) {
            if (k === 'cid-theme') throw new DOMException('Bloqueado')
            return set.call(this,k,v)
        }
    }""")
    p.click('#themeBtn')
    confirmar_tema(p, 'light')
    assert 'nesta sessão' in p.inner_text('#announcer')
    assert p.evaluate('JSON.stringify(tables.registos)') == registos
    p.context.close()
    print('Tema do dispositivo, escolha, reposição e armazenamento indisponível OK')

def verificar_barra(p, inferior):
    barra = p.locator('#tabs').bounding_box()
    if inferior:
        assert abs(barra['y'] + barra['height'] - p.viewport_size['height']) < 1, barra
    else:
        assert barra['y'] < 64, barra
    assert p.locator('#tabs .tab:visible').evaluate_all("""botoes => botoes.every(b => {
        const r=b.getBoundingClientRect()
        return r.height>=44 && r.width>=44 && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })""")

def operacao_movel():
    p = init('operacional', toque=True)
    p.emulate_media(reduced_motion='no-preference', contrast='more')
    verificar_barra(p, True)
    p.evaluate("""() => {
        tables.manobras.push(...Array.from({length:22},(_,i)=>i+3).map(id=>({
            id,nome:id===3 ? 'Elevação em corda' : 'Teste ' + id,ativo:true
        })))
        st.movesDirty=true
    }""")
    p.tap('[data-x=reg]')
    p.wait_for_selector('#myStatus [data-manobra="24"]')
    def lista_completa(painel, seletor):
        assert not painel.locator('.filtro-area, input[type=search], #soDisponiveis, #contaManobras, .sem-resultados').count()
        assert painel.locator('.area-manobras h3:visible').all_text_contents()==['Resgate com cordas','Teleférico']
        assert painel.locator('[data-area=cordas] '+seletor+':visible').count()==23
        assert painel.locator('[data-area=tele] '+seletor+':visible').count()==1
    reg=p.locator('#reg')
    lista_completa(reg,'.reg-cartao')
    assert p.locator('[data-manobra="1"]').is_disabled()
    assert p.locator('.reg-cartao').first.evaluate("e=>getComputedStyle(e).borderLeftWidth") == '2px'
    chamadas=p.evaluate("calls.length")
    p.tap('[data-manobra="3"]')
    p.wait_for_timeout(240)
    ok=p.locator('#confirmOk').bounding_box()
    assert ok['y']>p.viewport_size['height']*.75 and ok['height']>=48, ok
    p.tap('#confirmCancel')
    assert p.evaluate("calls.length") == chamadas and p.evaluate('tables.registos.length') == 3
    lista_completa(reg,'.reg-cartao')
    for num in (2,3,4):
        p.tap('[data-manobra="2"]')
        p.wait_for_selector('#posModal:visible')
        assert p.locator('#posModal button.pos-option:disabled').count() == num-1
        p.tap(f'.pos-option[data-pos="{num}"]')
        p.wait_for_function('n=>tables.registos.length===n && !document.querySelector("#myStatus[aria-busy]")',arg=num+2)
    lista_completa(reg,'.reg-cartao')
    assert p.locator('[data-manobra="2"]').is_disabled()
    p.clock.set_fixed_time(datetime.datetime(2026,12,29,0,1,tzinfo=datetime.timezone.utc))
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    p.wait_for_selector('[data-manobra="2"]:enabled')
    lista_completa(reg,'.reg-cartao')
    assert p.locator('[data-manobra="1"]').is_enabled()
    p.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
    verificar_barra(p, True)
    historico=p.locator('#historicoMeu').bounding_box()
    assert historico['y']+historico['height'] <= p.locator('#tabs').bounding_box()['y']
    p.tap('[data-x=team]')
    p.wait_for_selector('#teams .team-card-tall')
    equipa=p.locator('#team')
    lista_completa(equipa,'.team-card')
    chamadas=p.evaluate('calls.length')
    assert '48 avaliações' in p.inner_text('#teamReadiness')
    p.tap('#filtroEquipa summary')
    p.locator('.team-user-check[data-u="u1"]').check()
    assert '24 avaliações' in p.inner_text('#teamReadiness')
    lista_completa(equipa,'.team-card')
    assert p.evaluate("calls.length") == chamadas
    assert p.evaluate("tables.registos.length") == 6
    p.set_viewport_size(dict(width=844,height=390))
    verificar_barra(p, False)
    p.close()
    print('24 manobras nos dois separadores, toque, barra, contraste, posições e mudança de dia OK')

def testar_rede():
    p = init('operacional')
    pos(p)
    p.context.set_offline(True)
    p.wait_for_selector('#offlineBanner.show')
    p.click('#posModal [data-pos="2"]')
    p.wait_for_function("document.querySelector('#rm').textContent.includes('Nada foi enviado')")
    assert p.evaluate("escritas===0 && tables.registos.length===3")
    p.context.set_offline(False)
    p.wait_for_selector('#avisoDados.hide',state='attached')
    assert p.evaluate("escritas===0")
    p.evaluate("perderResposta=true")
    pos(p)
    p.click('#posModal [data-pos="2"]')
    p.wait_for_selector('#rm.ok')
    assert 'confirmado no histórico' in p.inner_text('#rm')
    assert p.evaluate("escritas===1 && tables.registos.length===4")
    p.evaluate("perderResposta='sem-leitura'")
    pos(p)
    p.click('#posModal [data-pos="3"]')
    p.wait_for_selector('#avisoRegistos:visible')
    p.wait_for_selector('#reg [data-repetir-painel]')
    assert p.evaluate("escritas===2 && tables.registos.length===5")
    p.evaluate("failed=''")
    p.click('#avisoRegistos button')
    p.wait_for_selector('#avisoRegistos.hide',state='attached')
    p.wait_for_selector('#myStatus [data-manobra="2"]')
    pos(p)
    assert p.locator('#posModal .pos-option:disabled').count()==3
    p.keyboard.press('Escape')
    assert p.evaluate("escritas===2 && tables.registos.length===5")
    # Um registo noutra sessão deve aparecer ao retomar a aplicação.
    p.evaluate("tables.registos.push({...tables.registos[0],id:99,posicao:4})")
    p.clock.set_fixed_time(datetime.datetime(2026,12,28,12,3,tzinfo=datetime.timezone.utc))
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    p.wait_for_selector('#myStatus [data-manobra="2"]:disabled')
    assert p.evaluate('escritas===2')
    p.close()

    p = init('chefe_turno')
    tab(p, 'manage')
    assert p.locator('#cf details[open]').count()==2
    p.locator('.batch-user').first.check()
    p.locator('.batch-move').first.check()
    p.check('#customDateToggle')
    p.fill('#customDate','2026-12-27')
    p.context.set_offline(True)
    p.wait_for_selector('#offlineBanner.show')
    p.click('#batchSubmit')
    assert 'Nada foi enviado' in p.inner_text('#gm')
    p.context.set_offline(False)
    p.wait_for_function("document.querySelector('#avisoDados').innerText.includes('trabalho em curso')")
    assert p.evaluate("escritas===0")
    p.click('#avisoDados button')
    p.wait_for_selector('#avisoDados.hide',state='attached')
    assert p.locator('#cf input:checked').count()==3 and p.input_value('#customDate')=='2026-12-27'
    p.click('#batchSubmit')
    p.wait_for_selector('#confirmModal:visible')
    p.context.set_offline(True)
    p.wait_for_selector('#offlineBanner.show')
    p.context.set_offline(False)
    p.wait_for_function("document.querySelector('#avisoDados').innerText.includes('trabalho em curso')")
    assert p.is_visible('#confirmModal') and p.evaluate('escritas===0')
    p.evaluate("perderResposta=true")
    p.click('#confirmOk')
    p.wait_for_selector('#gm.ok')
    assert 'confirmados no histórico' in p.inner_text('#gm')
    assert p.evaluate("escritas===1 && tables.registos.length===4")
    assert p.locator('#cf input:checked').count()==0
    p.close()
    print('Recuperação da ligação, histórico, lote e retoma OK')

def gestao_turno():
    for largura in [320,390,1280]:
        p=init('chefe_turno',largura,toque=largura<=390)
        p.evaluate("""() => {
            tables.profiles[1].nome = "Operacional de teste com um nome comprido"
            tables.manobras.push(...Array.from({length:22},(_,i)=>({
                id:i+3, nome:i===1 ? "Manobra de instrução com uma designação extensa" : "Manobra "+(i+3), ativo:true
            })))
            st.movesDirty=true
        }""")
        tab(p,'manage')
        def largura_correta():
            assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
        largura_correta()
        assert p.locator('#cf .batch-move:visible').count()==23
        assert p.inner_text('#loteUsers')=='Equipa'
        for grupo in ['Teleférico','Todos','Equipa']:
            p.click('#loteUsers')
            assert p.inner_text('#loteUsers')==grupo and p.locator('.batch-user:checked').count()==0
        p.check('.batch-user[value="u1"]')
        p.check('.batch-move[value="1"]')
        p.check('.batch-move[value="3"]')
        p.check('#customDateToggle')
        p.fill('#customDate','2026-12-24')
        assert p.inner_text('#batchSubmit')=='Rever 2 registos'
        if largura<=390:
            p.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
            assert p.locator('#batchSubmit').evaluate("""b=>{
                const r=b.getBoundingClientRect()
                return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            }""")
            assert p.locator('.batch-move').last.bounding_box()['y'] < p.locator('.lote-revisao').bounding_box()['y']
        p.click('[data-gestao=efetivo]')
        largura_correta()
        assert p.locator('#indicesEfetivo strong').all_text_contents()==['5%','4%','25%']  # A posição 1 tem peso 3 em 6.
        p.select_option('#ordemEfetivo','menor')
        assert p.locator('#users summary .g-numero').first.inner_text()=='9102'
        p.click('[data-pessoa=u2] summary')
        assert p.locator('.g-pessoa[open] .g-pratica').count()==23
        assert p.locator('.g-pessoa[open] .g-posicoes>div').count()==4
        largura_correta()
        p.click('[data-pessoa=u2] .g-gerir')
        p.click('[data-pessoa=u2] .user-star')
        p.click('#passModalClose')
        p.click('[data-pessoa=u2] .del')
        p.click('#passModalClose')
        assert p.inner_text('[data-historico=u2]')=='Ver histórico'
        p.click('[data-historico=u2]')
        assert p.locator('[data-gestao=consulta]').get_attribute('aria-pressed')=='true'
        p.wait_for_selector('.g-resultado')
        assert p.input_value('#findUser')=='u2' and p.locator('.g-resultado').count()==1
        p.click('#limparConsulta')
        p.click('#findToday')
        p.wait_for_function('st.find.total===3')
        p.select_option('#findMove','2')
        p.wait_for_function('st.find.total===1')
        assert 'Posição 1' in p.inner_text('#all')
        p.click('.g-resultado')
        p.click('#deleteSelected')
        p.click('#passModalClose')
        assert p.evaluate('escritas===0 && st.selected.size===1')
        p.click('#limparConsulta')
        assert p.evaluate('st.selected.size===0 && !document.querySelector("#all").childElementCount')
        largura_correta()
        p.click('[data-gestao=cf]')
        assert p.input_value('#customDate')=='2026-12-24' and p.locator('#cf :checked').count()==4
        p.click('#loteMoves')
        assert p.is_disabled('#batchSubmit') and p.locator('.batch-user:checked').count()==1
        p.close()
    p=init('gestor')
    p.evaluate("""() => {
        tables.registos.push(...Array.from({length:26},(_,i)=>({
            id:4+i,user_id:"u2",manobra_id:1,realizado_em:"2026-11-"+String(i+1).padStart(2,"0")
        })))
        tables.registos.push({id:30,user_id:"u3",manobra_id:1,realizado_em:"2026-11-28"})
    }""")
    tab(p,'manage')
    p.click('[data-gestao=efetivo]')
    assert not p.locator('#users .g-gerir,#users .user-star,#users .del').count()
    p.keyboard.press('/')
    p.wait_for_selector('#findUser:focus')
    p.select_option('#findMove','1')
    p.wait_for_function('st.find.total===28')
    p.locator('.g-resultado').first.click()
    p.click('#allNext')
    p.wait_for_function('st.find.page===2 && st.find.status==="done"')
    assert p.locator('.g-resultado').count()==3
    p.locator('.g-resultado').last.click()
    assert p.evaluate('st.selected.size===2')
    p.click('#deleteSelected')
    pwok(p)
    p.wait_for_function('st.find.total===26 && st.selected.size===0')
    assert p.evaluate('tables.registos.length===28 && tables.registos.some(r=>r.id===30)')
    p.evaluate('failed="registos"')
    p.click('#findToday')
    p.wait_for_selector('#repetirConsulta')
    p.evaluate('failed=""')
    p.click('#repetirConsulta')
    p.wait_for_function('st.find.status==="done"')
    p.close()

    p=init('chefe_turno')
    tab(p,'manage')
    p.click('[data-gestao=efetivo]')
    p.click('[data-pessoa=u2] summary')
    p.click('.g-gerir')
    p.click('.user-star')
    pwok(p)
    p.wait_for_function('tables.profiles[1].gestor===true')
    p.wait_for_selector('.user-star:text("Retirar acesso")',state='attached')
    p.click('.g-gerir')
    p.click('.del')
    pwok(p)
    p.wait_for_function('st.people.length===1')
    assert p.locator('.batch-user').count()==1 and p.evaluate('tables.registos.length===3')
    p.close()
    print('Gestão com 24 manobras, lote, prontidão, histórico, paginação, acessos e confirmações OK')

def registo_e_equipa():
    for largura in [320,390,1280]:
        p=init('operacional',largura,toque=largura<=390)
        def sem_cortes():
            assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
        def visivel(seletor):
            return p.locator(seletor).evaluate("""e=>{
                const r=e.getBoundingClientRect();
                return e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
            }""")
        assert p.inner_text('#meuRingPct')=='75%'
        assert p.locator('#areasMinhas strong').all_text_contents()==['100%','50%']
        tab(p,'team')
        assert p.inner_text('#ringPct')=='63%'
        assert p.locator('#areasEquipa strong').all_text_contents()==['100%','25%']
        assert p.locator('.op-estados b').all_text_contents()==['2','1','0','1']
        sem_cortes()
        p.evaluate("""() => {
            tables.manobras.push(...Array.from({length:22},(_,i)=>({
                id:i+3, nome:i===0 ? "Acesso à vítima em plano inclinado" : "Manobra "+(i+3), ativo:true
            })))
            st.movesDirty=true
        }""")
        tab(p,'reg')
        assert p.inner_text('#meuRingPct')=='6%'
        leituras=p.evaluate('calls.length')
        plano=abrir(p,'Meu')
        prioridade=plano.locator('[data-ir-manobra]').first
        assert prioridade.get_attribute('data-ir-manobra')=='3'
        prioridade.click()
        assert visivel('[data-manobra="3"]')
        assert not p.is_visible('#confirmModal')
        p.click('#areasMinhas [data-ir-area=tele]')
        assert visivel('#myStatus [data-area=tele] h3')
        assert p.locator('#myStatus .reg-cartao:visible').count()==24
        assert p.evaluate('escritas===0 && calls.length')==leituras
        p.click('#reg [data-ir-resumo]')
        assert visivel('#regTitulo')
        p.click('#planoMeu .ip>summary')
        p.click('#areasMinhas [data-ir-area=tele]')
        if largura>900:
            p.click('#planoMeu .ip>summary')
            p.wait_for_timeout(140)
            assert visivel('#planoMeu summary')
            p.click('#planoMeu .ip>summary')
        p.locator('[data-manobra="7"]').evaluate('e=>e.scrollIntoView({block:"center"})')
        alvo=p.locator('[data-manobra="7"]')
        y=alvo.bounding_box()['y']
        alvo.click()
        assert p.evaluate('escritas===0')
        p.click('#confirmOk')
        p.wait_for_selector('#rm.ok')
        assert p.evaluate('escritas===1') and alvo.is_disabled()
        assert abs(alvo.bounding_box()['y']-y)<8
        assert p.inner_text('#meuRingPct')=='10%'
        assert p.inner_text('#totalHoje')=='3 registos'
        sem_cortes()
        tab(p,'team')
        leituras=p.evaluate('calls.length')
        plano=abrir(p,'Equipa')
        plano.locator('[data-ir-manobra="3"]').first.click()
        assert visivel('#teams [data-equipa-id="3"] .team-toggle')
        assert p.locator('#teams .open .op-pratica').count()==2
        p.click('#filtroEquipa summary')
        p.wait_for_timeout(320)
        p.check('.team-user-check[data-u="u1"]')
        assert p.locator('#teams .open .op-pratica').count()==1
        assert p.inner_text('#ringPct')=='10%'
        assert '9102' not in p.inner_text('#teams .open')
        assert p.locator('#teams .team-card:visible').count()==24
        p.click('#clearTeamFilter')
        assert p.locator('#teams .open .op-pratica').count()==2
        p.click('#areasEquipa [data-ir-area=tele]')
        assert visivel('#teams [data-area=tele] h3')
        assert p.evaluate('escritas===1 && calls.length')==leituras
        sem_cortes()
        p.close()
    print('Prontidão individual e de equipa, atalhos, lista completa, filtros e continuidade após guardar OK')

def simples(p):
    p.wait_for_selector('#confirmModal:visible')
    assert not p.is_visible('#passModal')
    p.click('#confirmOk')
    p.wait_for_timeout(160)


def nova_ficha():
    p=init("chefe_cordas",375,toque=True)
    tab(p,"tu")
    p.click('[data-ef=diretorio]')
    p.fill('#procurarFicha','9101')
    def abrir_ficha(mat):
        p.click('.novo-op summary')
        assert not p.locator('#opExt').count()
        for sel in ('.ef-nav','#procurarFicha','#listaTurnos','#opAcesso','#opEmail','#opCordas','#opQuartel'):
            assert p.is_hidden(sel),sel
        p.fill('#opMat',mat)
        p.fill('#opNome','Teste local')
        p.fill('#opNum',mat)
        assert not p.input_value('#opCompanhia')
    abrir_ficha('8820')
    p.click('#opCancelar')
    p.wait_for_selector('#efConsulta')
    assert p.input_value('#procurarFicha')=='9101'
    abrir_ficha('8821')
    assert p.locator('#opCompanhia option').evaluate_all("els=>els.map(e=>e.value)")==['','CID']+[str(i)+'.ª Comp.' for i in range(1,7)]+['CCGMO','Escola (ERSBL)']
    assert p.locator('#opCompanhia').bounding_box()['y'] < p.locator('#opTurno').bounding_box()['y']
    p.click('#opAdd')
    assert 'companhia' in p.inner_text('#tum')
    p.select_option('#opCompanhia','CID')
    assert not p.locator('#opCordas,#opTele').count()
    p.check('#opTemrt')
    assert p.is_visible('#opAutoRT')
    p.check('#opAcesso')
    p.fill('#opEmail','ficticio@cm-lisboa.pt')
    for companhia in ['CCGMO','Escola (ERSBL)','6.ª Comp.']:
        p.select_option('#opCompanhia',companhia)
        assert p.is_hidden('#opAcesso') and not p.is_checked('#opAcesso') and p.is_hidden('#opEmail')
        assert p.input_value('#opEmail')=='' and p.is_hidden('#opAutoRT')
        assert p.is_checked('#opTemrt')
    p.fill('#opQuartel','Quartel de teste')
    p.select_option('#opTurno','1')
    p.click('#opAdd')
    p.click('#confirmCancel')
    assert p.input_value('#opMat')=='8821' and not p.evaluate('escritas')
    p.click('#opAdd')
    simples(p)
    p.wait_for_selector('.novo-op:not([open])')
    assert p.evaluate("""()=>{const f=tables.profiles.find(x=>x.matricula===8821);
      return f.role==='externo'&&!f.turno_id&&f.turno_origem&&f.companhia==='6.ª Comp.'&&!f.auth_id&&!f.email&&!f.equipa_cordas&&!f.equipa_rt&&f.qualificacoes.includes('rt')}""")
    p.fill('#procurarFicha','8821')
    p.click('#resultadosFicha .ficha-btn')
    p.click('#fichaMenuBtn')
    p.click('#fichaCompanhia')
    assert p.locator('#companhiaDestino option').count()==9
    p.select_option('#companhiaDestino','1.ª Comp.')
    p.click('#companhiaOk')
    p.click('#passModalClose')
    assert p.evaluate("tables.profiles.find(x=>x.matricula===8821).companhia==='6.ª Comp.'")
    p.click('#fichaBack')
    abrir_ficha('8822')
    p.select_option('#opCompanhia','CID')
    p.select_option('#opTurno','1')
    assert not p.locator('#opCordas,#opTele').count()
    p.check('#opTemrt')
    assert p.is_hidden('#opEmail') and not p.is_checked('#opAcesso')
    p.click('#opAdd')
    simples(p)
    p.wait_for_selector('.novo-op:not([open])')
    assert p.evaluate("""()=>{const f=tables.profiles.find(x=>x.matricula===8822);
      return f.role==='operacional'&&f.turno_id===1&&!f.auth_id&&!f.cordas_definido&&!f.equipa_cordas&&f.equipa_rt}""")
    p.fill('#procurarFicha','8822')
    p.click('#resultadosFicha .ficha-btn')
    p.click('#fichaMenuBtn')
    p.click('#fichaChief')
    p.click('#passModalClose')
    p.click('#fichaMenuBtn')
    p.click('#fichaTurno')
    p.click('#turnoModalOk')
    p.click('#passModalClose')
    assert p.evaluate("tables.profiles.some(x=>x.matricula===8822&&x.role==='operacional'&&x.turno_id===1)")
    p.click('#fichaBack')
    abrir_ficha('8823')
    p.select_option('#opCompanhia','CID')
    p.select_option('#opTurno','1')
    p.check('#opAcesso')
    p.click('#opAdd')
    assert 'e-mail' in p.inner_text('#tum')
    p.fill('#opEmail','ficticio@cm-lisboa.pt')
    p.click('#opAdd')
    p.click('#passModalClose')
    assert not p.evaluate("tables.profiles.some(x=>x.matricula===8823)||calls.some(c=>c[0]==='signUp')")
    p.click('#opAdd')
    pwok(p)
    p.wait_for_function("tables.profiles.some(x=>x.matricula===8823&&x.auth_id==='conta-ficticio')")
    assert p.evaluate("calls.filter(c=>c[0]==='signUp').length===1")
    p.close()
    print('Nova ficha · navegação, 9 companhias, alterações de origem, RT, cancelamento e acesso opcional OK')


def modal_cursos():
    p=init("chefe_cordas",375,toque=True)
    tab(p,'tu')
    p.click('.ficha-turno[data-u=u1]')
    def abrir_curso(tipo):
        p.click('.curso-btn[data-c="curso_'+tipo+'"]')
        p.wait_for_selector('#cursoHistModal[open] #cursoCarregar',state="hidden")
        p.wait_for_selector('#cursoHistModal[open]')
    def cabe():
        p.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
        assert p.evaluate("""() => {
          const m=document.querySelector('#cursoHistModal'),r=m.getBoundingClientRect();
          return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight+1 &&
            [...m.querySelectorAll('.ch-entrada, .ch-corpo, .ch-acoes, .ch-campos, input')].every(x=>x.scrollWidth<=x.clientWidth+1);
        }""")
    abrir_curso('ra')
    p.wait_for_selector('#cursoHistNovo')
    assert not p.is_visible('#cursoHistEdit') and not p.is_visible('#cursoHistDel') and not p.is_visible('#cursoPassado')
    assert p.locator('#cursoHistModal').get_attribute('aria-labelledby')=='cursoHistTitle'
    cabe()
    p.click('#cursoDia')
    p.keyboard.type('31022024')
    assert 'válida' in p.inner_text('#cursoErro')
    p.click('#cursoHistAdd')
    assert not p.is_visible('#passModal') and p.evaluate('escritas===0')
    p.fill('#cursoHistNovo','2021-08-03')
    assert '29/12/2022' in p.inner_text('#cursoErro')
    p.fill('#cursoHistNovo','2027-01-03')
    assert 'futura' in p.inner_text('#cursoErro')
    p.click('#cursoHoje')
    assert p.input_value('#cursoHistNovo')=='2026-12-28'
    p.locator('#cursoDia').select_text()
    p.keyboard.type('29022024')
    assert p.input_value('#cursoHistNovo')=='2024-02-29'
    assert '29/02/2028' in p.inner_text('#cursoPrevisao')
    p.click('#cursoHistAdd')
    p.wait_for_selector('#confirmModal:visible')
    assert '29/02/2024' in p.inner_text('#confirmMsg') and '9101' in p.inner_text('#confirmMsg')
    p.keyboard.press('Escape')
    p.wait_for_selector('#cursoHistNovo')
    assert p.input_value('#cursoHistNovo')=='2024-02-29' and p.evaluate('escritas===0')
    p.click('#cursoHistAdd')
    simples(p)
    p.wait_for_selector('#cursoHistMsg[data-tom=ok]')
    assert '29/02/2024' in p.inner_text('#cursoHistAtivoData')
    assert not p.is_visible('#cursoHistDel')
    p.fill('#cursoHistNovo','2025-01-02')
    p.click('#cursoHistAdd')
    simples(p)
    p.wait_for_selector('#cursoHistMsg[data-tom=ok]')
    p.click('#cursoPassado summary')
    assert p.locator('#cursoHistList li').count()==2
    assert '02/01/2025' in p.inner_text('#cursoHistAtivoData')
    p.click('#cursoHistEdit')
    assert p.is_visible('#cursoHistDel') and p.input_value('#cursoHistNovo')=='2025-01-02'
    p.fill('#cursoHistNovo','2025-02-03')
    p.click('#cursoHistAdd')
    simples(p)
    p.wait_for_selector('#cursoHistMsg[data-tom=ok]')
    assert '03/02/2025' in p.inner_text('#cursoHistAtivoData')
    p.click('#cursoHistEdit')
    p.click('#cursoHistDel')
    assert '29/02/2024' in p.inner_text('#passModalDesc')
    pwok(p)
    p.wait_for_selector('#cursoHistMsg[data-tom=ok]')
    assert '29/02/2024' in p.inner_text('#cursoHistAtivoData') and p.evaluate("escritas===4")
    p.click('#cursoHistClose')
    abrir_curso('ru')
    p.wait_for_selector('#cursoHistEdit')
    assert 'RA' in p.inner_text('#cursoNota') and not p.is_visible('#cursoForm')
    p.click('#cursoHistEdit')
    assert p.is_visible('#cursoForm') and not p.is_visible('#cursoHoje')
    p.click('#cursoCancelar')
    assert not p.is_visible('#cursoForm')
    p.keyboard.press('Escape')
    p.wait_for_selector('#cursoHistModal',state='hidden')
    p.evaluate("window.failed='cursos_historico'")
    p.click('.curso-btn[data-c=curso_rt]')
    p.wait_for_selector('#cursoRepetir')
    assert not p.is_visible('#cursoForm')
    p.evaluate("window.failed=''")
    p.click('#cursoRepetir')
    p.wait_for_selector('#cursoHistEdit')
    p.click('#cursoHistEdit')
    p.click('#cursoHistDel')
    p.evaluate("tables.cursos_historico.push({id:990,user_id:'u1',tipo:'rt',data:'2026-04-04'})")
    pwok(p)
    p.wait_for_selector('#cursoHistMsg[data-tom=aviso]')
    assert '04/04/2026' in p.inner_text('#cursoHistAtivoData') and p.evaluate("escritas===4")
    p.set_viewport_size({'width':320,'height':568})
    p.click('#cursoPassado summary')
    cabe()
    p.set_viewport_size({'width':700,'height':320})
    cabe()
    p.click('#cursoHistClose')
    assert p.evaluate("document.body.style.overflow!== 'hidden'")
    p.close()
    print('Cursos · escrita, calendário, validação, validade, correção, eliminação, RA, conflitos e retoma OK')


def efetivo():
    p=init("chefe_cordas",390,toque=True)
    p.click('#ov [data-ef-pendentes]')
    p.wait_for_selector('#efBuscaCurso')
    p.click('[data-ef="equipas"]')
    p.click('.ficha-turno[data-u="u1"]')
    p.click('#efEditar summary')
    assert not p.locator('#efCordas,#efTele').count()
    p.check('#efTemra')
    assert p.is_checked('#efSeguera') and not p.is_checked('#efSegueru') and p.is_disabled('#efSegueru')
    p.click('#efGuardar')
    simples(p)
    p.wait_for_selector('#efEditar:not([open])')
    assert 'RA sem data' in p.inner_text('.ef-alertas')
    assert 'Cordas' in p.inner_text('.ef-perfil') and 'T1' in p.inner_text('.ef-perfil')
    assert 'Dispensado por RA' in p.inner_text('[data-c="curso_ru"]')
    p.click('#efTreinos summary')
    p.wait_for_selector('#efTreinos li')
    p.click('#fichaBack')
    p.click('[data-ef="cursos"]')
    p.fill('#efBuscaCurso','8101')
    assert p.locator('.ef-linha').count()==2
    p.click('#efFiltros summary')
    p.select_option('[data-filtro=t]','ra')
    assert p.locator('.ef-linha').count()==1
    p.click('.ef-processo')
    p.select_option('#efEstado','agendado')
    p.fill('#efPrevista','2027-01-20')
    p.click('#efProcesso [type=submit]')
    simples(p)
    p.wait_for_selector('.ef-processo:has-text("Agendado")')
    assert 'Data em falta' in p.inner_text('.ef-prazo')
    p.check('.ef-check')
    p.evaluate('window.print=()=>window.impresso=true')
    p.click('#efPdf')
    assert p.evaluate("window.impresso && document.querySelectorAll('#printArea tbody tr').length===1")
    with p.expect_download() as download:
        p.click('#efCsv')
    assert '8101' in download.value.path().read_text(encoding="utf-8-sig")
    p.click('.ef-processo')
    p.select_option('#efEstado','concluido')
    p.click('#efProcesso [type=submit]')
    p.wait_for_selector('#cursoHistNovo:visible')
    assert p.is_enabled('#cursoHistNovo') and 'Concluir' in p.inner_text('#cursoHistAdd')
    p.close()
    p=init("chefe_cordas",320,toque=True)
    tab(p,'tu')
    p.click('.novo-op summary')
    p.fill('#opMat','8991')
    p.fill('#opNum','7991')
    p.fill('#opNome','Externo Teste')
    p.select_option('#opCompanhia','6.ª Comp.')
    p.check('#opTemru')
    p.check('#opTemra')
    p.check('#opTemrt')
    assert not p.locator('#opCordas,#opTele').count()
    assert p.evaluate('document.documentElement.scrollWidth<=320')
    p.click('#opAdd')
    simples(p)
    p.wait_for_selector('.novo-op:not([open])')
    assert p.evaluate("tables.profiles.find(x=>x.matricula==8991).acompanhamento.join()")== "ra,rt"
    p.click('[data-grupo=fora]')
    assert '7991' in p.inner_text('#listaTurnos')
    p.click('[data-ef=cursos]')
    p.fill('#efBuscaCurso','8991')
    assert p.locator('.ef-linha').count()==2
    assert p.evaluate('document.documentElement.scrollWidth<=320')
    p.close()
    print('Efetivo, só teleférico, revalidações, proposta e ficha externa sem equipa OK')


def gestao_qualificados():
    for largura in [320,390,1280]:
        p=init("chefe_cordas",largura,toque=largura<500)
        p.evaluate("""() => {
          Object.assign(tables.profiles[0],{equipa_cordas:true,equipa_rt:true,qualificacoes:['ru','rt'],acompanhamento:['ru','rt'],versao_efetivo:1});
          Object.assign(tables.profiles[1],{equipa_cordas:false,equipa_rt:false,qualificacoes:['ra'],acompanhamento:['ra'],versao_efetivo:1});
          tables.profiles.push({id:'extra-rt',matricula:8500,nome:'RT sem data',numero_operacional:'9200',role:'operacional',turno_id:1,ativo:true,equipa_cordas:false,equipa_rt:true,qualificacoes:['rt'],acompanhamento:['rt'],versao_efetivo:1});
          tables.profiles.push({id:'extra-outro',matricula:8501,nome:'Sem curso',numero_operacional:'9201',role:'operacional',turno_id:1,ativo:true,equipa_cordas:false,equipa_rt:false,qualificacoes:[],acompanhamento:[],versao_efetivo:1});
          tables.profiles.push({id:'extra-ext',matricula:8502,nome:'Outra companhia',numero_operacional:'9202',role:'externo',turno_id:null,ativo:true,equipa_cordas:false,equipa_rt:false,qualificacoes:['rt'],acompanhamento:['rt'],versao_efetivo:1});
          (async()=>{(await import('./state.js')).invalidatePeople()})();
        }""")
        p.wait_for_timeout(100)
        tab(p,'tu')
        p.click('.ef-turno [data-grupo="1"]')
        assert p.locator('.ef-membro').count()==4
        assert 'Cordas · 1' in p.inner_text('.ef-turno-medidas')
        assert 'Teleférico · 2' in p.inner_text('.ef-turno-medidas')
        assert not p.locator('[data-eqcordas],[data-decidir]').count()
        assert 'Sem curso' in p.inner_text('#listaTurnos') and 'Outra companhia' not in p.inner_text('#listaTurnos')
        p.locator('.ef-membro [data-u="extra-rt"]').click()
        p.click('#efEditar summary')
        assert not p.locator('#efCordas,#efTele').count() and p.is_visible('#efAutoRT')
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        p.click('#fichaBack')
        p.click('.novo-op summary')
        p.select_option('#opCompanhia','CID')
        p.check('#opTemrt')
        assert p.is_visible('#opAutoRT')
        p.select_option('#opCompanhia','CCGMO')
        assert p.is_hidden('#opAutoRT')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        p.close()
    print('Gestão do turno · consulta das decisões, cursos sem equipa, RT automático OK')

def filtro_lote():
    for role in ["chefe_turno","gestor","chefe_cordas"]:
      for largura in [320,390,1280]:
        p=init(role,largura,toque=largura<=390)
        p.evaluate("""() => {
          Object.assign(tables.profiles[0],{numero_operacional:"9900",equipa_cordas:true,equipa_rt:true,cordas_definido:true,qualificacoes:["ru","rt"]});
          Object.assign(tables.profiles[1],{numero_operacional:"9901",equipa_cordas:false,equipa_rt:true,cordas_definido:true,qualificacoes:["rt"]});
          for(const [id,n,ec,rt,q] of [["a",9000,true,false,["ra"]],["b",8000,false,false,["ru"]],["c0",7000,false,false,[]]]) {
            tables.profiles.push({id,nome:"Teste "+id,numero_operacional:String(n),matricula:n,turno_id:1,ativo:true,role:"operacional",equipa_cordas:ec,equipa_rt:rt,cordas_definido:true,qualificacoes:q});
          }
          st.peopleDirty=true;
        }""")
        if role=="chefe_cordas":
            tab(p,"tu")
            p.click('.ef-turno [data-grupo="1"]')
            grupos=p.locator('.ef-efetivo-grupo')
            assert grupos.count()==2
            assert grupos.nth(0).locator('.ef-pessoa[data-u]').evaluate_all("els=>els.map(e=>e.dataset.u)")==["a","u1"]
            assert grupos.nth(1).locator('.ef-pessoa[data-u]').evaluate_all("els=>els.map(e=>e.dataset.u)")==["c0","b","u2"]
            assert grupos.locator('.ef-grupo-conta').all_text_contents()==["2","3"]
            assert p.evaluate('escritas===0 && document.documentElement.scrollWidth===innerWidth')
            p.close()
            continue
        tab(p,'manage')
        def visiveis():
            return p.locator('.batch-user:visible').evaluate_all("els=>els.map(e=>e.value)")
        assert p.inner_text('#loteUsers')=='Equipa' and visiveis()==["a","u1"]
        assert p.locator('.batch-user:checked').count()==0
        p.check('.batch-user[value=a]')
        p.click('#loteUsers')
        assert p.inner_text('#loteUsers')=='Teleférico' and visiveis()==["u1","u2"]
        assert p.locator('.batch-user:checked').count()==0 and 'cordas' in p.inner_text('#loteForaFiltro')
        assert p.inner_text('#loteTipo')=='Posições'
        assert p.locator('#batchMoves label:visible strong').all_text_contents()==["Resgatador 1","Resgatador 2","Terra","VE"]
        p.check('.batch-user[value=u2]')
        for n in ["1","2"]:
            p.check('.batch-move[value="'+n+'"]')
        assert p.inner_text('#batchSubmit')=='Rever 2 registos'
        p.click('#batchSubmit')
        p.wait_for_selector('#confirmModal:visible')
        assert p.is_hidden('#posModal') and '9901 (Resgatador 1)' in p.inner_text('#confirmMsg') and '9901 (Resgatador 2)' in p.inner_text('#confirmMsg')
        p.click('#confirmCancel')
        p.click('#loteUsers')
        assert p.inner_text('#loteUsers')=='Todos' and visiveis()==["b","a","u1","u2"]
        assert p.locator('.batch-user:checked').count()==1
        assert p.inner_text('#batchUsersCount')=='1 / 4'
        assert p.inner_text('#loteTipo')=='Manobras'
        assert p.locator('#batchMoves label:visible strong').all_text_contents()==["Progressão em corda"]
        p.check('.batch-user[value=b]')
        p.click('#loteUsers')
        assert p.inner_text('#loteUsers')=='Equipa' and visiveis()==["a","u1"]
        assert p.locator('.batch-user:checked').count()==2
        assert '8000' in p.inner_text('#loteForaFiltro') and 'teleférico' in p.inner_text('#loteForaFiltro')
        p.check('.batch-move[value="1"]')
        assert p.inner_text('#batchSubmit')=='Rever 2 registos'
        p.click('#batchSubmit')
        p.wait_for_selector("#confirmModal:visible")
        assert '9000' in p.inner_text('#confirmModal') and '8000' in p.inner_text('#confirmModal') and '9901' not in p.inner_text('#confirmModal')
        p.click('#confirmCancel')
        assert p.locator('.batch-user:checked').count()==2
        p.click('#loteUsers') # Teleférico: botão não cruza nem sobrepõe o contador.
        assert p.locator('#loteUsers').bounding_box()['x'] >= p.locator('#batchUsersCount').bounding_box()['x']+p.locator('#batchUsersCount').bounding_box()['width']
        p.click('[data-gestao=efetivo]')
        grupos=p.locator('.g-efetivo-grupo')
        assert grupos.count()==2
        assert grupos.nth(0).locator('.g-pessoa').evaluate_all("els=>els.map(e=>e.dataset.pessoa)")==["a","u1"]
        assert grupos.nth(1).locator('.g-pessoa').evaluate_all("els=>els.map(e=>e.dataset.pessoa)")==["c0","b","u2"]
        assert grupos.locator('h4 .g-conta').all_text_contents()==["2","3"]
        assert p.evaluate('escritas===0 && document.documentElement.scrollWidth===innerWidth')
        p.close()
    print('Efetivo agrupado, ciclo Equipa/Teleférico/Todos e seleção individual OK')

def lote_posicoes():
    for role in ["chefe_turno","gestor"]:
      for largura in [320,390,1280]:
        p=init(role,largura,toque=largura<=390)
        tab(p,'manage')
        p.check('.batch-user[value=u1]')
        p.check('.batch-move[value="1"]')
        p.click('#loteUsers')
        assert p.inner_text('#loteTipo')=='Posições'
        assert not p.locator('.batch-user:checked,.batch-move:checked').count()
        p.check('.batch-user[value=u1]')
        p.check('.batch-user[value=u2]')
        p.check('.batch-move[value="1"]')
        p.check('.batch-move[value="2"]')
        assert p.inner_text('#batchSubmit')=='Rever 4 registos'
        assert p.inner_text('#loteManobras')=='2'
        p.click('#batchSubmit')
        p.wait_for_selector('#confirmModal:visible')
        assert p.is_hidden('#posModal')
        msg=p.inner_text('#confirmMsg')
        for n in ["9101","9102"]:
            for pos in ["Resgatador 1","Resgatador 2"]:
                assert n+" ("+pos+")" in msg
        assert "4 registos" in msg and "Progressão" not in msg
        p.click('#confirmCancel')
        assert p.evaluate('escritas===0')
        p.click('#loteUsers')
        assert p.inner_text('#loteUsers')=='Todos' and p.inner_text('#batchSubmit')=='Rever 1 registo'
        p.click('#loteUsers')
        assert p.inner_text('#loteUsers')=='Equipa' and p.inner_text('#batchSubmit')=='Rever 1 registo'
        p.click('#loteUsers')
        assert p.inner_text('#batchSubmit')=='Rever 4 registos'
        p.click('#batchSubmit')
        p.click('#confirmOk')
        p.wait_for_selector('#gm.ok')
        assert "1 duplicado" in p.inner_text('#gm') and p.evaluate('tables.registos.length===6')
        assert p.evaluate('tables.registos.filter(r=>r.manobra_id==2).some(r=>r.user_id==="u2"&&r.posicao===2)')
        assert not p.locator('.batch-user:checked,.batch-move:checked').count()
        p.click('#loteUsers')
        assert p.inner_text('#batchSubmit')=='Rever 1 registo'
        assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
        p.close()
    print('Lotes separados: posições comuns, revisão direta, duplicados e rascunhos preservados OK')

def prontidao_turno():
    for largura in [320,390,1280]:
        p=init("chefe_turno",largura,toque=largura<500)
        p.evaluate("""() => {
          Object.assign(tables.profiles[0],{equipa_cordas:true,equipa_rt:true,cordas_definido:true,versao_efetivo:1});
          Object.assign(tables.profiles[1],{equipa_cordas:false,equipa_rt:true,cordas_definido:true,versao_efetivo:1});
          tables.profiles.push({id:'novo',numero_operacional:'9020',nome:'Sem curso nem acesso',turno_id:1,ativo:true,role:'operacional',equipa_cordas:false,equipa_rt:false,tem_conta:false,tem_curso_cordas:false,cordas_definido:false,versao_efetivo:1});
        }""")
        tab(p,'manage')
        p.click('[data-gestao=efetivo]')
        def totais():
            return p.locator('#gruposEfetivo strong').all_text_contents()
        assert totais()==['3','1','2','1']
        assert p.locator('#users details').count()==3
        base=p.locator('#indicesEfetivo strong').all_text_contents()
        p.click('[data-listar=pendentes]')
        assert p.locator('#users details').count()==1
        p.click('[data-pessoa=novo] summary')
        assert not p.locator('[data-pessoa=novo] [aria-pressed=true]').count()
        assert p.is_visible('.g-curso') and p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        p.click('[data-pessoa=novo] [data-decidir=false]')
        p.click('#confirmCancel')
        assert totais()==['3','1','2','1'] and p.evaluate('escritas===0')
        p.click('[data-pessoa=novo] [data-decidir=false]')
        simples(p)
        assert totais()==['3','1','2','0']
        p.click('[data-listar=todos]')
        p.click('[data-pessoa=novo] summary')
        assert p.locator('[data-pessoa=novo] [data-decidir=false]').get_attribute('aria-pressed')=='true'
        assert p.locator('#indicesEfetivo strong').all_text_contents()==base
        p.click('[data-pessoa=novo] [data-decidir=true]')
        simples(p)
        assert totais()==['3','2','2','0']
        assert p.locator('#indicesEfetivo strong').all_text_contents()[1]=='50%'
        p.click('[data-pessoa=novo] [data-decidir=false]')
        simples(p)
        assert p.locator('#indicesEfetivo strong').all_text_contents()==base
        assert p.evaluate("tables.registos.length===3&&escritas===3")
        p.click('[data-pessoa=u2] summary')
        p.evaluate("tables.profiles[1].versao_efetivo++")
        p.click('[data-pessoa=u2] [data-decidir=true]')
        simples(p)
        assert p.evaluate("!tables.profiles[1].equipa_cordas&&tables.profiles[1].equipa_rt&&escritas===3")
        p.close()
    p=init("gestor")
    tab(p,'manage')
    p.click('[data-gestao=efetivo]')
    assert not p.locator('[data-decidir]').count()
    p.close()
    p=init("operacional")
    p.evaluate("""async()=>{
       Object.assign(tables.profiles[0],{equipa_cordas:false,equipa_rt:false,cordas_definido:false})
       tables.manobras.push({id:11,ativo:true,especial:false,nome:"Treino pontual"})
       st.movesDirty=st.peopleDirty=true
       await ui.renderMine(true)
    }""")
    assert p.inner_text('#meuRingPct')=='—'
    assert not p.locator('#myStatus [data-manobra="2"]').count()
    p.click('#myStatus [data-manobra="11"]')
    simples(p)
    p.wait_for_function('tables.registos.length===4')
    assert p.inner_text('#meuRingPct')=='—' and p.evaluate('!tables.profiles[0].equipa_cordas')
    p.close()
    print('Prontidão por turno, estados, permissões, seleção concorrente e treino pontual OK')


def trocar_companhia():
    p=init("chefe_cordas",320,toque=True)
    p.evaluate("""() => Object.assign(tables.profiles[0],{equipa_cordas:true,equipa_rt:true,cordas_definido:true,qualificacoes:['rt'],versao_efetivo:1})""")
    tab(p,'tu')
    p.click('.ficha-turno[data-u=u1]')
    for destino,turno in [('Escola (ERSBL)',''),('CCGMO','2'),('CID','3')]:
        p.click('#fichaMenuBtn')
        p.click('#fichaCompanhia')
        assert p.is_disabled('#companhiaOk')
        p.select_option('#companhiaDestino',destino)
        assert p.is_disabled('#companhiaOk')==(destino=='CID')
        assert p.is_hidden('#companhiaQuartel')==(destino=='CID')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if turno: p.select_option('#companhiaTurno',turno)
        p.click('#companhiaOk')
        assert destino in p.inner_text('#passModalDesc')
        pwok(p)
        p.wait_for_selector('#fichaMenuBtn')
        assert p.evaluate("tables.profiles[0].matricula===8101&&tables.profiles[0].auth_id==='login1'&&tables.registos.length===3&&tables.profiles[0].equipa_rt&&!tables.profiles[0].equipa_cordas")
        if destino!='CID':
            assert p.evaluate("v=>tables.profiles[0].companhia===v&&tables.profiles[0].role==='externo'&&!tables.profiles[0].turno_id",destino)
    assert p.evaluate("tables.profiles[0].role==='operacional'&&tables.profiles[0].turno_id===3&&!tables.profiles[0].cordas_definido")
    p.close()
    print('Troca entre companhias, regresso à CID, turno e identidade OK')


def catalogo_manobras():
    p=init('chefe_cordas',390,toque=True)
    p.evaluate("""() => {
      tables.manobras[0].especial=false;
      tables.manobras.push(...Array.from({length:22},(_,i)=>({id:i+3,ativo:true,especial:false,nome:"Ancoragem "+(i+1)})),
        {id:25,nome:"Desvio com maca",ativo:false,especial:false});
      tables.manobras[3].nome="Movimentação de maca com grua e mudança de direção";
      window.cacheLimit=6;
    }""")
    tab(p,'mv')
    p.wait_for_selector('.mc-linha')
    assert p.locator('.mc-linha:visible').count()==24
    assert p.locator('#mvBusca').is_hidden() and p.locator('#mvFicha').is_hidden()
    assert p.locator('.mc-linha').first.bounding_box()['height']>=44
    assert p.locator('[data-mv="1"] b').inner_text()=='40%'
    p.select_option('#mvTurno','1')
    assert p.locator('[data-mv="1"] b').inner_text()=='100%'
    p.select_option('#mvOrdem','prontidao')
    p.click('#mvLupa')
    p.fill('#mvBusca','teleferico')
    assert p.locator('.mc-linha:visible').count()==1
    p.click('[data-mv="2"]')
    assert p.locator('.mv-rename,.mv-disable').count()==0
    assert 'Protegida' in p.inner_text('#mvFicha') and '25%' in p.inner_text('#mvFicha')
    p.click('[data-mv-pos="4"]')
    assert 'Posição VE' in p.inner_text('.mc-equipa') and '2 sem registo' in p.inner_text('.mc-equipa')
    p.click('#mvVoltar')
    assert p.input_value('#mvBusca')=='teleferico'
    p.click('#mvLupa')
    p.click('[data-mv="1"]')
    p.click('.mv-rename')
    p.fill('#mvNew','  DESVIO   com maca ')
    p.click('#mvAdd')
    assert 'desativada' in p.inner_text('#mvm')
    p.click('#mvOutra')
    p.click('.mv-enable')
    pwok(p)
    p.wait_for_selector('.mv-disable')
    assert p.evaluate("tables.manobras.find(x=>x.id===25).ativo && escritas===1")
    p.click('#mvVoltar')
    p.click('#mvNova')
    p.fill('#mvNew','PROGRESSAO em corda')
    p.press('#mvNew','Enter')
    assert 'Já existe' in p.inner_text('#mvm')
    p.fill('#mvNew','Nova   prática')
    p.press('#mvNew','Enter')
    p.click('#passModalClose')
    p.wait_for_selector('#mvEditor[open]')
    assert p.input_value('#mvNew')=='Nova   prática' and p.evaluate('escritas===1')
    p.click('#mvAdd')
    pwok(p)
    p.wait_for_selector('#mvTitulo:text("Nova prática")')
    p.click('.mv-rename')
    p.fill('#mvNew','Treino <novo> & cordas')
    p.click('#mvAdd')
    pwok(p)
    assert p.inner_text('#mvTitulo')=='Treino <novo> & cordas' and not p.locator('#mvTitulo novo').count()
    p.click('.mv-disable')
    pwok(p)
    p.wait_for_selector('.mv-enable')
    p.click('#mvVoltar')
    assert p.locator('#mvArquivo[open] [data-mv="26"]').count()==1
    assert p.evaluate('escritas===4 && tables.registos.length===3')
    p.click('[data-mv="1"]')
    p.click('.mv-disable')
    p.evaluate("tables.manobras[0].nome='Mudança concorrente'")
    pwok(p)
    p.wait_for_selector('#mvTitulo:text("Mudança concorrente")')
    assert p.evaluate('tables.manobras[0].ativo && escritas===4')
    p.close()
    p=init('chefe_cordas',1280)
    p.evaluate("failed='cid_estado'")
    tab(p,'mv')
    p.wait_for_selector('#mv .repetir')
    assert 'indisponíveis' in p.inner_text('#mv') and '0%' not in p.inner_text('#mv')
    p.evaluate("failed=''")
    p.click('#mv [data-repetir-painel]')
    p.wait_for_selector('#mvFicha .mc-anel')
    p.click('[data-mv="2"]')
    assert 'Teleférico' in p.inner_text('#mvTitulo')
    assert p.locator('#mvLista').is_visible() and p.locator('#mvFicha').is_visible()
    p.select_option('#mvTurno','4')
    assert 'Sem operacionais elegíveis' in p.inner_text('#mvFicha')
    p.fill('#mvBusca','xxx')
    assert 'Nenhuma manobra' in p.inner_text('#mvLista')
    p.click('#mvLimpar')
    assert p.locator('.mc-linha').count()==2
    p.close()
    print('OK catálogo, indicadores, proteção do teleférico, duplicados, edição e concorrência')

def identidade():
    p=init('chefe_cordas',360,toque=True)
    tab(p,'tu')
    p.click('.novo-op summary')
    p.fill('#opMat','8101')
    p.fill('#opNome','Teste local')
    p.fill('#opNum','77')
    p.select_option('#opCompanhia','CID')
    p.select_option('#opTurno','1')
    p.click('#opAdd')
    assert 'já registada' in p.inner_text('#tum')
    p.fill('#opMat','8212')
    p.click('#opAdd')
    simples(p)
    p.wait_for_function('tables.profiles.some(x=>x.id==="f8212" && !x.auth_id && x.nome==="Teste local")')
    assert not p.evaluate('calls.some(c=>c[0]==="signUp")')
    p.fill('#procurarFicha','8212')
    p.click('#resultadosFicha .ficha-btn')
    p.click('.ficha-acesso summary')
    assert 'Sem conta' in p.inner_text('.ficha-acesso') and not p.locator('#fichaLink').count()
    for alvo in ('teste21','teste22'):
        p.fill('#emailAcesso',alvo+'@cm-lisboa.pt')
        p.click('#ligarConta')
        pwok(p)
        p.wait_for_function('v=>tables.profiles.some(x=>x.id==="f8212" && x.auth_id==="conta-"+v)',arg=alvo)
        p.click('.ficha-acesso summary')
        assert 'Reenviar' in p.inner_text('#fichaLink')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    p.click('#retirarConta')
    pwok(p)
    p.wait_for_function('tables.profiles.some(x=>x.id==="f8212" && !x.auth_id && !x.email)')
    p.evaluate('tables.profiles.find(x=>x.id==="f8212").ativo=false;st.peopleDirty=true')
    p.click('#fichaBack')
    p.fill('#procurarFicha','8212')
    p.click('[data-retomar-mat="8212"]')
    p.fill('#opNum','78')
    p.click('#opAdd')
    simples(p)
    p.wait_for_function('tables.profiles.some(x=>x.id==="f8212" && x.ativo && x.numero_operacional==="78")')
    assert p.evaluate('tables.profiles.filter(x=>x.matricula===8212).length===1')
    p.close()
    p=init('operacional')
    assert p.evaluate('st.user.id!==st.profile.id && st.profile.id==="u1" && st.myRows.length===2')
    p.close()
    print('OK matrícula, reativação e conta independente')

def relatorios_e_auditoria():
    import csv
    p=init('chefe_cordas',390,toque=True)
    p.evaluate("""() => {
      const alvo=tables.profiles[1];
      const depois={...tables.profiles[4],ativo:false};
      tables.auditoria=[
        {id:1,tabela:'profiles',operacao:'UPDATE',registo_id:alvo.id,dados_antigos:{...alvo,numero_operacional:"32",turno_id:2},dados_novos:alvo,criado_em:'2026-12-19T10:20:00Z',user_numero:'123'},
        {id:2,tabela:'profiles',operacao:'UPDATE',registo_id:depois.id,dados_antigos:tables.profiles[4],dados_novos:depois,criado_em:'2026-12-18T10:20:00Z',user_numero:'123'}
      ];
      tables.profiles[4]=depois;
      for(let i=1;i<=26;i++) tables.registos.push({...tables.registos[1],id:100+i,
        realizado_em:'2026-12-'+String(i).padStart(2,'0'),criado_em:'2026-12-27T23:45:00Z',criado_por:'u2'});
      window.cacheLimit=7;
    }""")
    tab(p,'au')
    p.wait_for_selector('#auNext')
    assert p.locator('.ra-entrada').count()==25
    assert not p.locator('#auRefinar').evaluate('e=>e.open')
    p.select_option('#rpTurno','1')
    p.click('#rpGen')
    p.wait_for_selector('#rpOut .relatorio')
    assert p.locator('#rpOut [data-quadro=m] tbody tr').count()==1
    assert p.locator('#rpOut [data-quadro=posicoes] tbody tr').count()==4
    assert p.locator('#rpOut [data-quadro=atividade] tr').filter(has_text='Total CID').locator('td').last.text_content()=='29'
    antes=p.inner_html('#rpOut')
    leituras=p.evaluate('calls.length')
    p.click('#auNext')
    assert p.locator('.ra-entrada').count()==4
    p.click('#auRefinar summary')
    p.select_option('#auTipo','late')
    p.fill('#auNum','9101')
    p.fill('#auPor','9102')
    p.select_option('#auMove','1')
    assert p.locator('.ra-contagens b').first.inner_text()=='26'
    with p.expect_download() as ev:
        p.click('#auCsv')
    with open(ev.value.path(),encoding='utf-8-sig') as file:
        linhas=list(csv.reader(file))
    assert len(linhas)==27 and all(l[2]=='9101' and l[6]=='9102' for l in linhas[1:])
    p.click('#auLimpar')
    p.click('[data-auditar=alteracoes]')
    p.fill('#auNum','32')
    p.select_option('#auTurno','2')
    assert '32 → 9102' in p.inner_text('.ra-entradas') and 'T2 → T1' in p.inner_text('.ra-entradas')
    assert p.locator('.ra-entrada').count()==1 and p.inner_html('#rpOut')==antes
    assert p.evaluate('calls.length')==leituras
    p.fill('#auTo','2026-11-30')
    p.click('#auFilter')
    assert 'anterior' in p.inner_text('#auMsg') and p.is_disabled('#auCsv')
    assert not p.is_visible('#auResultados') and p.evaluate('calls.length')==leituras
    p.click('#rpAudit')
    p.wait_for_selector('#auNext')
    assert p.input_value('#auTurno')=='1' and p.input_value('#auTo')=='2026-12-28'
    assert p.inner_html('#rpOut')==antes
    p.locator('.audit-del').first.click()
    assert '910' in p.inner_text('#passModalDesc')
    p.click('#passModalClose')
    assert p.evaluate('escritas')==0
    p.locator('.audit-del').first.click()
    pwok(p)
    p.wait_for_selector('#auNext')
    assert p.evaluate('escritas')==1 and p.evaluate('tables.registos.length')==28
    assert not p.inner_html('#rpOut') and p.input_value('#auTurno')=='1'
    p.click('#auLimpar')
    p.click('[data-auditar=alteracoes]')
    p.click('.audit-reat')
    pwok(p)
    p.wait_for_selector('.audit-reat',state='detached')
    assert p.evaluate('escritas===2 && tables.profiles[4].ativo')
    assert p.evaluate('document.documentElement.scrollWidth===innerWidth')
    p.close()
    print('Relatórios por turno, histórico, paginação, datas, filtros locais, CSV completo e confirmações OK')


def retoma_silenciosa():
    for largura in [390,1280]:
        p=init("chefe_cordas",largura,toque=largura<=390)
        minuto=0
        def retomar():
            nonlocal minuto
            minuto+=3
            p.clock.set_fixed_time(datetime.datetime(2026,12,28,12,0,tzinfo=datetime.timezone.utc)+datetime.timedelta(minutes=minuto))
            p.evaluate("document.activeElement?.blur();document.dispatchEvent(new Event('visibilitychange'))")
        def pedidos(t): return p.evaluate("(t)=>calls.filter(c=>c[0]===t).length",t)
        def sem_aviso(): assert p.is_hidden('#avisoDados'),p.inner_text('#avisoDados')
        tab(p,'au')
        p.wait_for_selector('#auPainel:not(.hide)')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        rel=p.locator('#rpOut').inner_html()
        p.click('[data-auditar=alteracoes]')
        if not p.locator('#auRefinar').evaluate('e=>e.open'):p.click('#auRefinar summary')
        p.fill('#auNum','9101')
        p.evaluate("document.activeElement.blur()")
        antes=pedidos('auditoria')
        retomar()
        p.wait_for_function("(n)=>calls.filter(c=>c[0]==='auditoria').length>n",arg=antes)
        p.wait_for_timeout(300)
        sem_aviso()
        assert p.locator('#rpOut').inner_html()==rel
        assert p.input_value('#auNum')=='9101' and p.get_attribute('[data-auditar=alteracoes]','aria-pressed')=='true'
        p.evaluate("failed='auditoria'")
        retomar()
        p.wait_for_function("document.querySelector('#avisoDados').innerText.includes('Não foi possível atualizar')")
        assert p.is_hidden('#auPainel') and p.is_disabled('#auCsv')
        assert p.locator('#rpOut').inner_html()==rel
        p.evaluate("failed=''")
        p.click('#avisoDados button')
        p.wait_for_selector('#avisoDados.hide',state='attached')
        assert p.input_value('#auNum')=='9101' and p.is_visible('#auPainel')
        p.fill('#auFrom','2026-12-10')
        retomar()
        p.wait_for_timeout(300)
        sem_aviso()
        assert p.input_value('#auFrom')=='2026-12-10' and p.is_hidden('#auPainel')
        tab(p,'tu')
        p.click('[data-ef=cursos]')
        p.click('#efFiltros summary')
        assert p.locator('#efFiltros').evaluate('e=>e.open')
        antes=pedidos('profiles')
        retomar()
        p.wait_for_function("(n)=>calls.filter(c=>c[0]==='profiles').length>n+1",arg=antes)
        p.wait_for_timeout(300)
        sem_aviso()
        assert p.locator('#efFiltros').evaluate('e=>e.open')
        p.click('[data-ef=diretorio]')
        p.fill('#procurarFicha','9101')
        p.click('#resultadosFicha .ficha-btn')
        p.click('.ficha-acesso summary')
        retomar()
        p.wait_for_timeout(500)
        sem_aviso()
        assert p.locator('.ficha-acesso').evaluate('e=>e.open')
        # Se a edição começar enquanto a leitura está em trânsito, não substituir o formulário.
        p.evaluate("""()=>{window.originalFrom=api.db.from;window.leituraPendente=false;
          api.db.from=t=>{const q=originalFrom(t);
            if(t==="profiles"){const range=q.range.bind(q);q.range=(...args)=>{
              range(...args);const then=q.then.bind(q);q.then=(resolver,rejeitar)=>{
                leituraPendente=true;setTimeout(()=>then(resolver,rejeitar),900);
              };return q;};}
            return q;};
        }""")
        retomar()
        p.wait_for_function('leituraPendente')
        p.click('#efEditar summary')
        original=p.input_value('#efNome')
        p.fill('#efNome','Edição durante a leitura')
        p.wait_for_selector('#avisoDados:visible')
        assert p.input_value('#efNome')=='Edição durante a leitura'
        p.evaluate('api.db.from=originalFrom')
        p.fill('#efNome',original)
        p.click('#efEditar summary')
        p.wait_for_selector('#avisoDados.hide',state='attached',timeout=8000)
        p.click('#efEditar summary')
        retomar()
        p.wait_for_timeout(300)
        sem_aviso()
        assert p.locator('#efEditar').evaluate('e=>e.open')
        original=p.input_value('#efNome')
        p.fill('#efNome','Alteração ainda não guardada')
        retomar()
        p.wait_for_selector('#avisoDados:visible')
        assert 'trabalho em curso' in p.inner_text('#avisoDados')
        p.click('#avisoDados button')
        assert p.input_value('#efNome')=='Alteração ainda não guardada'
        p.fill('#efNome',original)
        p.click('#efEditar summary')
        p.evaluate("document.activeElement.blur()")
        p.wait_for_selector('#avisoDados.hide',state='attached',timeout=8000)
        p.click('#fichaBack')
        p.click('.novo-op summary')
        retomar()
        p.wait_for_timeout(300)
        sem_aviso()
        p.fill('#opMat','8799')
        retomar()
        p.wait_for_selector('#avisoDados:visible')
        p.click('#opCancelar')
        p.wait_for_selector('#avisoDados.hide',state='attached',timeout=8000)
        assert p.evaluate('escritas===0')
        p.close()
        print('Retoma silenciosa · filtros, relatórios, ficha, rascunhos e atualização automática',largura,tema_inicial)

def area_pessoal():
    for role in ["operacional","chefe_turno","gestor"]:
      for largura in [320,390,768,1024,1280]:
        p=init(role,largura,toque=largura<=390)
        b=p.locator('[data-x="reg"]')
        assert b.inner_text()=="Área pessoal" and p.inner_text("#regTitulo")=="Área pessoal"
        assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
        assert b.evaluate("""e=>{const s=e.querySelector('span').getBoundingClientRect(),r=e.getBoundingClientRect();return s.left>=r.left-1&&s.right<=r.right+1&&s.top>=r.top-1&&s.bottom<=r.bottom+1}""")
        assert p.inner_text('#historicoMeu h3')=="O meu histórico"
        assert p.get_attribute('#mineArea','aria-label')=="Filtrar o meu histórico por área"
        p.click('#totalHoje')
        assert p.is_visible('#mine')
        assert p.locator('#historicoMeu').evaluate('e=>e.open')
        assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
        p.click('[data-x="team"]')
        b.click()
        assert p.is_visible('#regTitulo')
        p.click('#manualBtn')
        m=p.locator('#manualOperacionalModal:visible,#manualChefeModal:visible')
        assert m.is_visible() and "Área pessoal" in m.inner_text() and "O meu histórico" in m.inner_text()
        assert p.evaluate('escritas===0')
        p.close()
    p=init("chefe_cordas")
    assert p.is_hidden('[data-x="reg"]')
    p.close()
    print('Área pessoal: título, navegação, manual, perfis e cinco larguras OK')

def registo_coletivo():
    for role in ["chefe_turno","gestor"]:
      for largura in [320,355,390,555,556,768,1024,1280]:
        p=init(role,largura,toque=largura<=390)
        tab(p,'manage')
        b=p.locator('[data-gestao="cf"]')
        rotulo=b.locator('.g-curto' if largura<=555 else '.g-largo')
        assert rotulo.is_visible()
        assert rotulo.inner_text()==("Reg. coletivo" if largura<=555 else "Registo coletivo")
        assert b.get_attribute("aria-label")=="Registo coletivo"
        assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
        assert rotulo.evaluate("""e=>{const s=e.getBoundingClientRect(),r=e.closest('button').getBoundingClientRect(),i=e.closest('button').querySelector('.i').getBoundingClientRect();return s.left>=Math.max(r.left,i.right)-1&&s.right<=r.right+1&&s.top>=r.top-1&&s.bottom<=r.bottom+1}""")
        assert p.get_attribute('#cf','aria-label')=='Registo coletivo'
        assert p.inner_text('#batchSubmit')=='Rever registos'
        p.check('.batch-user[value=u1]')
        p.check('.batch-move[value="1"]')
        assert p.inner_text('#batchSubmit')=='Rever 1 registo'
        p.click('#loteUsers')
        p.check('.batch-user[value=u1]')
        p.check('.batch-move[value="1"]')
        p.check('.batch-move[value="2"]')
        assert p.inner_text('#batchSubmit')=='Rever 2 registos'
        p.click('#batchSubmit')
        p.wait_for_selector('#confirmModal:visible')
        assert p.is_hidden('#posModal') and "2 registos" in p.inner_text('#confirmMsg')
        p.click('#confirmCancel')
        h=p.get_by_role('button',name='Histórico',exact=True)
        assert h.is_visible() and h.get_attribute('aria-controls')=='consulta'
        assert h.evaluate("e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1")
        h.click()
        assert h.get_attribute('aria-pressed')=='true'
        assert p.is_visible('#consulta') and p.inner_text('#consultaTitulo')=='Pesquisar no histórico'
        assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
        p.click('#findToday')
        p.wait_for_function('st.find.status==="done" && st.find.total>0')
        p.click('#limparConsulta')
        assert p.locator('#all .g-resultado').count()==0
        p.click('#manualBtn')
        m=p.locator('#manualOperacionalModal:visible,#manualChefeModal:visible')
        assert m.get_by_text("Histórico",exact=True).count()==1
        assert m.is_visible() and " Lote" not in m.inner_text()
        assert p.evaluate('escritas===0')
        p.close()
    print('Registo coletivo: navegação, oito larguras, filtros, revisão e manual OK')

def testar_brasao_compacto():
    # O brasão mantém a geometria e transparência, sem transferir a versão de impressão.
    for tema in ('light', 'dark'):
        for largura in (320, 390, 1280):
            for role, seletor in [('inativo', '#auth .brasao'), ('operacional', '#app .brasao')]:
                p = browser.new_page(color_scheme=tema, viewport={'width': largura, 'height': 844},
                                     device_scale_factor=3, service_workers='block')
                p.route('**/*', handle)
                pedidos = []
                p.on('request', lambda r: pedidos.append(urlparse(r.url).path))
                p.goto('https://cid.test/index.html?r=' + role)
                img = p.locator(seletor)
                img.wait_for(state='visible')
                p.wait_for_function("e=>e.complete && e.naturalWidth===192", arg=img.element_handle())
                assert img.get_attribute('src') == 'icons/brasao-192-v1.webp'
                assert max(img.bounding_box()['width'], img.bounding_box()['height']) <= 48
                assert '/icons/brasao-192-v1.webp' in pedidos
                assert '/icons/icon-512.png' not in pedidos
                assert '/icons/emblema.png' not in pedidos
                p.close()
    print('Brasão compacto: login e aplicação, três larguras, dois temas e ecrã 3× OK')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'))
    registo_coletivo()
    if os.environ.get("CID_ONLY_COLETIVO"):
        assert not erros, erros
        browser.close()
        raise SystemExit(0)
    area_pessoal()
    if os.environ.get("CID_ONLY_AREA_PESSOAL"):
        assert not erros, erros
        browser.close()
        raise SystemExit(0)
    filtro_lote()
    lote_posicoes()
    if os.environ.get("CID_ONLY_FILTRO"):
        assert not erros, erros
        browser.close()
        raise SystemExit(0)
    retoma_silenciosa()
    if os.environ.get('CID_ONLY_RETOMA'):
        testar_rede()
        assert not erros, erros
        browser.close()
        raise SystemExit(0)
    prontidao_turno()
    trocar_companhia()
    nova_ficha()
    modal_cursos()
    efetivo()
    gestao_qualificados()
    catalogo_manobras()
    identidade()
    relatorios_e_auditoria()
    registo_e_equipa()
    gestao_turno()
    p = init('operacional',320)
    p.click('#totalHoje')
    p.select_option('#mineArea','tele')
    assert 'Teleférico' in p.inner_text('#mine') and 'Progressão' not in p.inner_text('#mine')
    p.select_option('#mineArea','cordas')
    assert 'Progressão' in p.inner_text('#mine') and 'Teleférico' not in p.inner_text('#mine')
    assert p.inner_text('#totalHoje')=='2 registos'
    p.click('#totalHoje')
    assert p.input_value('#mineArea')=='' and p.locator('#mine .mine-row').count()==2
    p.evaluate("""async()=>{
      tables.profiles[0].so_teleferico=true
      st.profile.so_teleferico=true
      st.peopleDirty=true
      await ui.renderMine(true)
    }""")
    so_rt = abrir(p,'Meu')
    assert 'prioridade' not in so_rt.inner_text().lower() and so_rt.locator('.ip-pos').count()==4
    assert not so_rt.locator('[data-vista="treinos"]').count()
    assert p.locator('#myStatus .area-manobras h3').all_text_contents()==['Resgate com cordas','Teleférico']
    assert p.locator('#areasMinhas [data-ir-area]').count()==1 and p.locator('#areasMinhas [data-ir-area=tele]').count()==1
    assert 'sem contar para a prontidão' in p.inner_text('#areasMinhas')
    assert p.evaluate("escritas===0 && tables.registos.length===3")
    p.close()
    print('Histórico por área e perfil só Teleférico OK')
    testar_rede()
    testar_brasao_compacto()
    testar_temas()
    operacao_movel()
    for width in [390, 320, 1280]:
        p = init('chefe_cordas', width)
        p.wait_for_timeout(1100)
        assert p.locator('.ov-company .ring').get_attribute('data-p') == '25'
        assert p.locator('#ovTele .ring').get_attribute('data-p') == '25'
        assert p.locator('.turno-card[data-t="1"] .ring').get_attribute('data-p') == '63'

        def measure(tag):
            widths = p.evaluate('[document.documentElement.clientWidth, document.documentElement.scrollWidth]')
            print(tag, widths)
            assert widths[0] >= widths[1], (tag, widths)
        confirmar_tema(p, tema_inicial)
        measure('inicio')
        verificar_barra(p, width<=680)
        for area in ['.ov-company', '#ovTele']:
            assert p.locator(area + ' .ring').evaluate("e => getComputedStyle(e).getPropertyValue('--p')") == '25'
            if width < 680:
                centros = p.locator(area).evaluate("""e => [...e.children].map(c => {
                    const r=c.getBoundingClientRect()
                    return r.x+r.width/2
                })""")
                assert max(centros) - min(centros) < 1, centros
        companhia(p, measure)
        p.click('#ovTele')
        p.wait_for_timeout(300)
        tele = abrir(p, 'Tele')
        assert tele.locator('.ip-pos').count() == 4
        assert not tele.locator('[data-vista="treinos"]').count()
        assert 'prioridade' not in tele.inner_text().lower() and 'Progressão' not in tele.inner_text()
        assert 'Teleférico' in tele.locator('.ip-resumo').inner_text()
        measure('tele')
        assert 'Hoje' in p.inner_text('#ov')
        assert p.locator('.tele-pos-reg:visible,.val-chip:visible').evaluate_all(
            'els=>els.length>0 && els.every(el=>el.offsetWidth>=44 && el.offsetHeight>=44)')
        p.click('#ov .tele-chip[data-u="u1"]')
        p.wait_for_selector('#fichaBack')
        assert 'Teleférico' in p.inner_text('#fichaBack')
        p.click('#fichaBack')
        p.wait_for_selector('#planoTele .ip')
        assert p.locator('#tabs [aria-current=page]').get_attribute('data-x') == 'ov'
        p.click('#ovBack')
        p.click('.turno-card[data-t="1"]')
        p.locator('#ov .team-card-tall .team-toggle').click()
        p.wait_for_timeout(330)
        turno = abrir(p, 'Turno')
        assert turno.locator('.ip-pessoa option').count() == 3
        assert 'cordas estão a verde' in turno.locator('.ip-saida').inner_text()
        assert p.locator('#ov .area-manobras h3').all_text_contents()==['Resgate com cordas','Teleférico']
        comparar(turno, '63%')
        measure('detalhe')
        tab(p, 'tu')
        measure('turnos')
        assert p.locator('.ficha-turno').first.bounding_box()['height'] >= 44
        p.fill('#procurarFicha', '9999')
        assert 'Nenhum' in p.inner_text('#resultadosFicha')
        p.fill('#procurarFicha', '9101')
        assert p.locator('#resultadosFicha .ficha-btn').count() == 1
        p.locator('#resultadosFicha .ficha-btn').click()
        p.click('#fichaBack')
        p.wait_for_selector('#procurarFicha')
        assert p.input_value('#procurarFicha') == '9101'
        p.locator('#resultadosFicha .ficha-btn').click()
        p.wait_for_selector('#fichaMenuBtn')
        assert 'Hoje' in p.inner_text('#tu .my-status')
        assert '50%' in p.inner_text('#tu') and '75%' in p.inner_text('#tu')
        ficha = abrir(p, 'Ficha')
        assert 'cordas estão a verde' in ficha.locator('.ip-saida').inner_text()
        assert 'Resgate com cordas · 100%' in p.inner_text('#tu')
        comparar(ficha, '75%')
        assert 'Cursos (2)' in ficha.inner_text()
        measure('ficha')
        p.click('.curso-btn[data-c="curso_ru"]')
        p.wait_for_selector('#cursoHistNovo')
        assert '29/12/2026' in p.inner_text('#cursoHistAtivoEstado')
        assert p.locator('#cursoHistNovo').get_attribute('max') == '2026-12-28'
        p.fill('#cursoHistNovo', '2026-03-20')
        p.click('#cursoHistAdd')
        p.click('#confirmCancel')
        p.click('#cursoHistClose')
        tab(p, 'au')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        assert p.locator('#rpOut .rp-kpis strong').all_text_contents() == ['25,0%', '40,0%', '25,0%', '2']
        assert p.locator('#rpOut table[data-quadro=m] tbody tr').first.locator('td').first.inner_text() == '62,5%'
        assert p.locator('#rpOut [data-quadro=m] tr').nth(1).locator('td').nth(1).inner_text() == '100,0%'
        measure('relatorio')
        p.fill('#rpMonth', '2026-01')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        assert p.locator('#rpOut .rp-kpis strong').all_text_contents() == ['0,0%', '0,0%', '0,0%', '0']
        p.select_option('#rpMode', 'anual')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        assert p.locator('#rpOut .rp-kpis strong').all_text_contents() == ['25,0%', '40,0%', '25,0%', '2']
        assert '01/01/2026 a 28/12/2026' in p.inner_text('#rpOut')
        p.fill('#rpYear', '2027')
        assert not p.locator('#rpPrint').is_visible() and not p.inner_text('#rpOut')
        p.click('#rpGen')
        assert not p.locator('#rpPrint').is_visible()
        assert 'válido' in p.inner_text('#rpOut')
        p.close()
        p = init('operacional', width)
        assert '50%' in p.inner_text('#myStatus')
        meu = abrir(p, 'Meu')
        assert not meu.locator('.ip-item').count() and 'cordas estão a verde' in meu.inner_text()
        assert p.locator('#myStatus .area-manobras h3').all_text_contents()==['Resgate com cordas','Teleférico']
        comparar(meu, '75%')
        assert 'estimativas' in meu.inner_text()
        vista(meu, 'cursos')
        assert meu.locator('.ip-selo').all_text_contents() == ['Até amanhã', '36 dias']
        measure('registar')
        leituras = p.evaluate("calls.filter(c=>c[0]==='registos').length")
        tab(p, 'team')
        p.click('#team summary')
        p.locator('.team-user-check[data-u="u1"]').check()
        p.wait_for_timeout(1150)
        assert p.inner_text('#ringPct') == '75%'
        assert p.locator('#teams .tele-card').count() == 1
        p.click('#teams .team-card-tall .team-toggle')
        p.wait_for_timeout(400)
        equipa = abrir(p, 'Equipa')
        assert not equipa.locator('.ip-item').count() and 'cordas estão a verde' in equipa.inner_text()
        assert p.locator('#teams .area-manobras h3').all_text_contents()==['Resgate com cordas','Teleférico']
        assert equipa.locator('[data-vista]').count() == 2
        assert '9102' not in equipa.inner_text()
        vista(equipa, 'posicoes')
        assert equipa.locator('.ip-pos').count() == 4 and not equipa.locator('.ip-frequencias').count()
        assert p.evaluate("calls.filter(c=>c[0]==='registos').length") == leituras
        assert not p.evaluate("calls.some(c=>c[0]==='auditoria')")
        measure('equipa')
        p.locator('#filtroEquipa > summary').click()
        p.wait_for_timeout(330)
        assert not p.locator('#filtroEquipa[open]').count()
        assert '9101' in p.inner_text('#teamSelection')
        p.click('#clearTeamFilter')
        p.wait_for_timeout(1100)
        assert p.inner_text('#ringPct') == '63%'
        assert 'Cordas · Todas as manobras a verde' in p.inner_text('#planoEquipa')
        assert 'Todo o turno' in p.inner_text('#teamSelection')
        p.locator('#filtroEquipa > summary').click()
        p.wait_for_timeout(330)
        p.evaluate('tables.registos.push(...[2,3,4].map(posicao=>({...tables.registos[0],posicao})));st.allDirty=true')
        p.locator('.team-user-check[data-u="u1"]').check()
        p.wait_for_timeout(1150)
        assert p.inner_text('#ringPct') == '100%'
        assert 'Cordas · Todas as manobras a verde' in p.inner_text('#planoEquipa')
        p.close()
        print('Aprovado', width)
    # Registo pessoal em dois toques. O primeiro só abre a confirmação.
    p = init('operacional', 320)
    assert p.locator('[data-manobra="1"]').is_disabled()
    p.evaluate("""() => {
        tables.manobras.push(...[3,4,5,6,7,8,9,10,11,12,13,14,15,16,17].map(id=>({
          id, nome: id===3 ? 'Elevação em corda' : 'Teste ' + id, ativo:true
        })))
        st.movesDirty=true
    }""")
    tab(p,'reg')
    meu = abrir(p,'Meu')
    assert meu.locator('.ip-item').count()==6
    meu.locator('[data-mais]').click()
    assert meu.locator('.ip-item').count()==15
    assert 'Teleférico' not in meu.locator('.ip-saida').inner_text()
    meu.locator('.ip > summary').click()
    assert p.locator('#myStatus .reg-cartao:visible').count() == 17
    for acao in ['Escape','Cancel','Ok']:
        p.click('[data-manobra="3"]')
        assert p.evaluate('tables.registos.length') == 3
        assert 'Elevação' in p.inner_text('#confirmMsg') and '28/12/2026' in p.inner_text('#confirmMsg')
        if acao == 'Escape':
            p.keyboard.press('Escape')
        else:
            p.click('#confirm' + acao)
        p.wait_for_timeout(140)
    assert p.evaluate('tables.registos.length') == 4
    assert p.locator('[data-manobra="3"]').is_disabled()
    assert p.inner_text('#totalHoje') == '3 registos'
    p.click('#totalHoje')
    assert p.locator('#historicoMeu[open]').is_visible() and 'Elevação em corda' in p.inner_text('#mine')
    p.locator('#historicoMeu summary').click()
    p.wait_for_timeout(330)
    assert p.locator('#myStatus .reg-cartao:visible').count() == 17
    p.evaluate('window.scrollTo(0,480)')
    p.wait_for_timeout(240)
    verificar_barra(p, True)
    p.click('[data-manobra="4"]')
    p.evaluate("failed='registos'")
    p.click('#confirmOk')
    p.wait_for_selector('#reg [data-repetir-painel]')
    assert 'por confirmar' in p.inner_text('#rm')
    p.evaluate("failed=''")
    p.click('#reg [data-repetir-painel]')
    p.wait_for_selector('[data-manobra="4"]')
    assert p.evaluate('tables.registos.length') == 4
    print('Lista completa, navegação e confirmação OK')
    p.close()
    # O relógio de Lisboa avança com o ecrã sempre aberto e uma pessoa selecionada.
    p = init('chefe_cordas', relogio=True)
    painel = abrir(p, 'Companhia')
    painel.locator('.ip-pessoa').select_option('u2')
    vista(painel, 'cursos')
    assert painel.locator('.ip-selo').first.inner_text() == 'Até amanhã'
    for intervalo, aviso in [('00:06:00', 'Último dia'), (86400000, 'Caducado')]:
        p.clock.fast_forward(intervalo)
        painel.locator('.ip-selo').filter(has_text=aviso).first.wait_for()
        assert painel.locator('.ip-pessoa').input_value() == 'u2'
        assert painel.locator('.ip[open] [data-vista="cursos"][aria-pressed=true]').count() == 1
    print('Mudança de dia e filtro OK')
    p.close()
    import csv
    p = init('chefe_cordas', 390)
    p.evaluate('()=>{\n  const antes={...tables.profiles[0],numero_operacional:"20",turno_id:2};\n  tables.auditoria=[\n    {id:1,tabela:\'profiles\',operacao:\'INSERT\',dados_novos:antes,registo_id:\'u1\',criado_em:\'2026-03-20T14:00:00Z\'},\n    {id:2,tabela:\'profiles\',operacao:\'UPDATE\',dados_antigos:antes,dados_novos:tables.profiles[0],registo_id:\'u1\',criado_em:\'2026-12-20T14:00:00Z\'},\n    ...tables.turnos.map((t,i)=>({id:3+i,tabela:\'turnos\',operacao:\'INSERT\',dados_novos:t,registo_id:String(t.id),criado_em:\'2025-01-01T10:00:00Z\'})),\n    ...tables.manobras.map((m,i)=>({id:7+i,tabela:\'manobras\',operacao:\'INSERT\',dados_novos:m,registo_id:String(m.id),criado_em:\'2025-01-01T10:00:00Z\'}))];\n  tables.registos.push({...tables.registos[0],id:99,posicao:3,realizado_em:\'2026-12-12\',criado_em:\'2026-12-13T04:30:00Z\'});\n  window.print=()=>{window.printed=document.querySelector(\'#printArea\').innerHTML}\n }')
    tab(p, 'au')
    p.wait_for_selector('#auCsv')
    with p.expect_download() as ev:
        p.click('#auCsv')
    with open(ev.value.path(), encoding='utf-8-sig') as file:
        rows = list(csv.reader(file))
    assert len(rows) == 5
    assert any((row[0] == '2026-12-12' and row[2:5] == ['20', 'T2', 'À data'] and ('[T]' in row[5]) for row in rows))
    p.click('#rpGen')
    p.wait_for_selector('.relatorio')
    p.locator('#rpOut .rp-interno').first.locator('summary').first.click()
    assert p.locator('#rpOut [data-quadro=atividade] tr').filter(has_text='T2').locator('td').last.inner_text()=='1'
    p.click('#rpPrint')
    assert p.evaluate("!!window.printed && !printed.includes('rp-interno') && !printed.includes('9102') && document.querySelectorAll('#printArea .rp-pagina').length===3")
    p.evaluate("document.querySelector('#printArea').innerHTML=printed")
    p.emulate_media(media='print')
    assert p.evaluate("getComputedStyle(document.documentElement).colorScheme") == 'light'
    assert p.locator('#printArea').evaluate('e=>getComputedStyle(e).backgroundColor') == 'rgb(255, 255, 255)'
    assert not p.locator('.mast').is_visible()
    assert p.pdf(format='A4', print_background=True, prefer_css_page_size=True).startswith(b'%PDF')
    print('CSV e impressão OK')
    p.close()
    for role in ['inativo', 'externo', 'gestor', 'chefe_turno', 'operacional', 'chefe_cordas']:
        p = init(role)
        if role in ['inativo', 'externo']:
            assert not p.locator('#app').is_visible()
            assert not p.locator('.ip').count()
        if role in ['gestor', 'chefe_turno']:
            tab(p, 'team')
            equipa = abrir(p, 'Equipa')
            assert not equipa.locator('[data-vista="cursos"]').count()
            comparar(equipa, '63%')
            assert not p.evaluate("calls.some(c=>c[0]==='auditoria')")
            tab(p, 'manage')
            assert p.locator('.batch-user').count() == 2
            assert p.locator('#batchMoves label:visible strong').all_text_contents()==['Progressão em corda']
            assert p.locator('#findMove optgroup').count()==2
            assert p.locator('#cf details[open]').count()==2
            for el in p.locator('#cf summary').all():
                el.click()
                el.click()
            p.locator('.batch-user').first.check()
            p.locator('.batch-move').first.check()
            p.click('#batchSubmit')
            p.click('#confirmOk')
            p.wait_for_timeout(240)
            assert '1 duplicado' in p.locator('#gm').text_content(), p.locator('#gm').text_content()
            p.evaluate("tables.profiles[0].so_teleferico = true; tables.profiles[1].curso_rt = null")
            tab(p, 'manage')
            for el in p.locator('#cf details').all():
                if el.get_attribute('open') is None:
                    el.locator('summary').click()
                    p.wait_for_timeout(330)
            while p.inner_text('#loteUsers')!='Todos':
                p.click('#loteUsers')
            for box in p.locator('.batch-user:visible,.batch-move').all():
                box.check()
            assert 'Rever 2 registos' == p.inner_text('#batchSubmit')
            assert '1 operacional fora da equipa' in p.inner_text('#batchPreview')
            p.check('#customDateToggle')
            p.fill('#customDate','2026-12-27')
            for acao in ['Cancel','Ok']:
                p.click('#batchSubmit')
                p.wait_for_selector('#confirmModal:visible')
                msg = p.inner_text('#confirmMsg')
                assert '27/12/2026' in msg and 'Progressão em corda · 9101, 9102' in msg and "sem alterar a prontidão" in msg, msg
                assert p.is_hidden('#posModal')
                p.click('#confirm' + acao)
                p.wait_for_timeout(230)
                assert p.evaluate('tables.registos.length') == (3 if acao=='Cancel' else 5)
            while p.inner_text('#loteUsers')!='Teleférico':
                p.click('#loteUsers')
            assert p.locator('.batch-user:visible').count()==1
            p.check('.batch-user[value=u1]')
            p.check('.batch-move[value="3"]')
            p.check('#customDateToggle')
            p.fill('#customDate','2026-12-27')
            p.click('#batchSubmit')
            p.wait_for_selector('#confirmModal:visible')
            assert p.is_hidden('#posModal') and '9101 (Terra)' in p.inner_text('#confirmMsg')
            p.click('#confirmOk')
            p.wait_for_function('tables.registos.length===6')
            assert p.evaluate('tables.registos.slice(-3).every(r=>r.realizado_em==="2026-12-27")')
        if role == 'operacional':
            assert p.locator('.tab:visible').count() == 2
            meu = abrir(p, 'Meu')
            vista(meu, 'cursos')
            for dia, aviso in [(29, 'Último dia'), (30, 'Caducado')]:
                p.clock.set_fixed_time(datetime.datetime(2026, 12, dia, 0, 0, tzinfo=datetime.timezone.utc))
                p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
                meu.locator('.ip-selo').filter(has_text=aviso).first.wait_for()
                assert meu.locator('.ip-selo').first.inner_text() == aviso
                assert p.locator('#customDate').get_attribute('max') == f'2026-12-{dia}'
            p.close()
            p = init(role)
            for mode in ['X', 'fora', 'Esc']:
                pos(p)
                if mode == 'X':
                    p.click('#posModalClose')
                elif mode == 'fora':
                    p.mouse.click(4, 4)
                else:
                    p.keyboard.press('Escape')
                p.wait_for_timeout(120)
                assert p.locator('#myStatus [data-manobra="2"]').is_enabled()
                assert p.evaluate('tables.registos.length') == 3
            pos(p)
            assert p.locator('.pos-option[data-pos="1"]').is_disabled()
            p.locator('.pos-option[data-pos="2"]').click()
            p.wait_for_selector('#rm.ok')
            assert p.evaluate('tables.registos.length') == 4
            pos(p)
            assert p.locator('.pos-option[data-pos="2"]').is_disabled()
            p.keyboard.press('Escape')
            assert p.evaluate('tables.registos.length') == 4
            assert '· 2' in p.locator('#mine').text_content()
            p.evaluate("failed='cid_estado'")
            tab(p, 'team')
            assert 'indisponíveis' in p.inner_text('#teamReadiness')
            p.evaluate("failed=''")
            p.click('#team [data-repetir-painel]')
            p.wait_for_selector('#teams .team-toggle')
            assert 'Verde' in p.inner_text('#teamReadiness')
            assert p.evaluate("st.people.every(x=>!('email' in x)&&!('curso_rt' in x))")
        if role == 'chefe_cordas':
            assert p.locator('#ov .info-btn').count() == 1
            p.evaluate("failed='cid_estado'")
            tab(p, 'ov')
            assert 'indisponíveis' in p.inner_text('#ov')
            p.evaluate("failed=''")
            tab(p, 'ov')
            assert p.locator('#ovTele .ring').get_attribute('data-p') == '25'
            tab(p, 'au')
            p.click('#rpGen')
            p.wait_for_timeout(200)
            assert p.locator('#rpPrint').is_visible()
            p.evaluate("failed='registos'")
            p.click('#rpGen')
            p.wait_for_timeout(240)
            assert p.locator('#rpGen').is_enabled() and (not p.locator('#rpPrint').is_visible())
            assert 'indisponível' in p.inner_text('#rpOut')
            p.evaluate("failed=''")
            p.click('#bkAnteriores summary')
            with p.expect_download() as ev:
                p.click('#bkExport')
                pwok(p)
            assert json.load(open(ev.value.path()))['meta']['contagens']['registos'] == 3
            with p.expect_download() as ev:
                p.click('#bkExportSql')
                pwok(p)
            assert 'COMMIT;' in ev.value.path().read_text()
            tab(p, 'tu')
            p.locator('.ficha-btn[data-u="u1"]').first.click()
            p.wait_for_timeout(120)
            p.locator('.curso-btn[data-c="curso_ru"]').click()
            p.fill('#cursoHistNovo', '2023-01-01')
            p.click('#cursoHistAdd')
            p.click('#confirmCancel')
            p.wait_for_timeout(250)
            assert 'atualizado' not in p.locator('#cursoHistMsg').text_content()
            p.click('#cursoHistClose')
            p.click('#who')
            p.fill('#trNome', 'Exemplo')
            p.fill('#trEmail', 'exemplo@cm-lisboa.pt')
            p.click('#trOk')
            pwok(p)
            assert p.evaluate("calls.some(c=>c[1]==='cancelar')&&!calls.some(c=>c[1]==='concluir')") and p.locator('#app').is_visible()
            p.evaluate("failed='auditoria'")
            tab(p, 'au')
            assert 'indisponível' in p.inner_text('#au')
        print('OK', role)
        p.close()
    p = browser.new_page(service_workers='block')
    p.route('**/*', lambda r: r.fulfill(body=' ', content_type='text/javascript') if '/supabase-config.js' in r.request.url else handle(r))
    p.goto('https://cid.test/index.html')
    p.wait_for_timeout(200)
    assert p.locator('#lf button').is_disabled() and 'Configuração' in p.inner_text('#am')
    print('OK configuração ausente')
    assert not erros, erros
    browser.close()
