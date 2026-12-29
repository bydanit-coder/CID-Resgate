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
        tables.manobras.push(...[3,4,5,6,7,8,9,10,11,12].map(id=>({
            id,nome:id===3 ? 'Elevação em corda' : 'Teste ' + id,ativo:true
        })))
        st.movesDirty=true
    }""")
    p.tap('[data-x=reg]')
    p.wait_for_selector('#soDisponiveis')
    assert p.inner_text('#contaManobras') == '12 de 12'
    assert p.locator('.reg-cartao').first.evaluate("e=>getComputedStyle(e).borderLeftWidth") == '2px'
    chamadas=p.evaluate("calls.length")
    p.tap('#areaReg input[value=tele]')
    assert p.inner_text('#contaManobras')=='1 de 12' and p.is_visible('#myStatus .reg-tele')
    p.tap('#areaReg input[value=cordas]')
    assert p.inner_text('#contaManobras')=='11 de 12' and not p.is_visible('#myStatus .reg-tele')
    p.tap('#soDisponiveis')
    assert p.inner_text('#contaManobras')=='10 de 12'
    p.tap('#areaReg input[value=""]')
    assert p.inner_text('#contaManobras') == '11 de 12'
    assert not p.locator('[data-manobra="1"]').is_visible()
    p.fill('#procurarManobra','elevacao')
    p.press('#procurarManobra','Enter')
    assert p.inner_text('#contaManobras') == '1 de 12'
    p.tap('[data-manobra="3"]')
    p.wait_for_timeout(240)
    ok=p.locator('#confirmOk').bounding_box()
    assert ok['y']>p.viewport_size['height']*.75 and ok['height']>=48, ok
    p.tap('#confirmCancel')
    assert p.evaluate("calls.length") == chamadas and p.evaluate('tables.registos.length') == 3
    assert p.locator('#myStatus .area-manobras h3:visible').all_text_contents()==['Resgate com cordas']
    p.fill('#procurarManobra','teleferico')
    assert p.locator('#myStatus .area-manobras h3:visible').all_text_contents()==['Teleférico']
    for num in (2,3,4):
        p.tap('[data-manobra="2"]')
        p.wait_for_selector('#posModal:visible')
        assert p.locator('#posModal button.pos-option:disabled').count() == num-1
        p.tap(f'.pos-option[data-pos="{num}"]')
        p.wait_for_function('n=>tables.registos.length===n && !document.querySelector("#myStatus[aria-busy]")',arg=num+2)
    assert p.locator('#semManobra').is_visible()
    assert p.inner_text('#contaManobras') == '0 de 12'
    assert not p.locator('#myStatus .area-manobras h3:visible').count()
    p.clock.set_fixed_time(datetime.datetime(2026,12,29,0,1,tzinfo=datetime.timezone.utc))
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    p.wait_for_selector('[data-manobra="2"]:enabled')
    assert p.is_checked('#soDisponiveis') and p.inner_text('#contaManobras') == '1 de 12'
    p.fill('#procurarManobra','inexistente')
    p.tap('#limparManobras')
    assert p.inner_text('#contaManobras') == '12 de 12' and not p.is_checked('#soDisponiveis')
    p.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
    verificar_barra(p, True)
    historico=p.locator('#historicoMeu').bounding_box()
    assert historico['y']+historico['height'] <= p.locator('#tabs').bounding_box()['y']
    p.tap('[data-x=team]')
    p.wait_for_selector('#procurarEquipa')
    chamadas=p.evaluate('calls.length')
    pct=p.inner_text('#ringPct')
    assert '24 avaliações' in p.inner_text('#teamReadiness')
    p.tap('#areaEquipa input[value=tele]')
    assert p.locator('#teams .team-card:visible').count()==1 and p.is_visible('#teams .team-card-tall')
    assert p.inner_text('#ringPct') == pct
    p.tap('#areaEquipa input[value=cordas]')
    assert p.locator('#teams .team-card:visible').count()==11
    p.fill('#procurarEquipa','elevacao')
    assert p.locator('#teams .team-card:visible').count()==1
    assert p.locator('#teams .area-manobras h3:visible').all_text_contents()==['Resgate com cordas']
    assert p.inner_text('#ringPct') == pct
    p.fill('#procurarEquipa','inexistente')
    p.tap('#limparPesquisaEquipa')
    assert p.locator('#teams .team-card:visible').count()==12 and p.is_checked('#areaEquipa input[value=""]')
    p.tap('#filtroEquipa summary')
    p.locator('.team-user-check[data-u="u1"]').check()
    assert '12 avaliações' in p.inner_text('#teamReadiness')
    assert p.evaluate("calls.length") == chamadas
    assert p.evaluate("tables.registos.length") == 6
    p.set_viewport_size(dict(width=844,height=390))
    verificar_barra(p, False)
    p.close()
    print('Toque, barra, contraste, filtros, posições e mudança de dia OK')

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
    for el in p.locator('#cf summary').all():
        el.click()
        p.wait_for_timeout(300)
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

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'))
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
    assert p.locator('#myStatus .area-manobras h3').all_text_contents()==['Teleférico']
    assert p.evaluate("escritas===0 && tables.registos.length===3")
    p.close()
    print('Histórico por área e perfil só Teleférico OK')
    testar_rede()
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
        p.click('#passModalClose')
        p.click('#cursoHistClose')
        tab(p, 'au')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        assert p.locator('#rpOut .indicadores strong').all_text_contents() == ['25%', '5', '3', '25%']
        assert p.locator('#rpOut table[data-quadro=m] tbody tr').first.locator('td').first.inner_text() == '63%'
        assert p.locator('#rpOut table[data-quadro=rt] tbody tr').first.locator('td').first.inner_text() == '25%'
        measure('relatorio')
        p.fill('#rpMonth', '2026-01')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        assert p.locator('#rpOut .indicadores strong').all_text_contents() == ['0%', '5', '0', '0%']
        p.select_option('#rpMode', 'anual')
        p.click('#rpGen')
        p.wait_for_selector('#rpOut .relatorio')
        assert p.locator('#rpOut .indicadores strong').all_text_contents() == ['25%', '5', '3', '25%']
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
    p.fill('#procurarManobra','inexistente')
    assert p.locator('#semManobra').is_visible()
    p.fill('#procurarManobra','elevacao')
    assert p.locator('.reg-cartao:visible').count() == 1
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
    p.fill('#procurarManobra','')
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
    print('Pesquisa, navegação e confirmação OK')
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
    assert 'T2 · 1' in p.inner_text('.relatorio')
    p.click('#rpPrint')
    assert p.evaluate("window.printed===document.querySelector('#rpOut').innerHTML")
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
            assert p.locator('#batchMoves .area-manobras h3').all_text_contents()==['Resgate com cordas','Teleférico']
            assert p.locator('#findMove optgroup').count()==2
            p.locator('#cf summary').first.click()
            p.wait_for_timeout(300)
            p.locator('#cf summary').last.click()
            p.wait_for_timeout(300)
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
            for box in p.locator('.batch-user,.batch-move').all():
                box.check()
            assert 'Rever 2 registos' == p.inner_text('#batchSubmit')
            assert 'Sem RT · 1' in p.inner_text('#batchPreview') and 'Só Teleférico · 1' in p.inner_text('#batchPreview')
            p.check('#customDateToggle')
            p.fill('#customDate','2026-12-27')
            p.click('#batchSubmit')
            p.wait_for_selector('#posModal:visible')
            assert '9101' in p.inner_text('#posModal')
            p.click('#posModalClose')
            assert p.evaluate('tables.registos.length') == 3
            for acao in ['Cancel','Ok']:
                p.click('#batchSubmit')
                p.click('#posModal [data-pos="3"]')
                p.wait_for_selector('#confirmModal:visible')
                msg = p.inner_text('#confirmMsg')
                assert '27/12/2026' in msg and '9101 (T)' in msg and 'Progressão em corda · 9102' in msg, msg
                p.click('#confirm' + acao)
                p.wait_for_timeout(230)
                assert p.evaluate('tables.registos.length') == (3 if acao=='Cancel' else 5)
            assert p.evaluate('tables.registos.slice(-2).every(r=>r.realizado_em==="2026-12-27")')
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
            p.click('#passModalClose')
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
