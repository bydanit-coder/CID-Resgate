"""Ensaio local em Chromium. Todos os pedidos são simulados e o envio de e-mails está desligado."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, mimetypes, datetime
from urllib.parse import urlparse
import os
root = Path(__file__).resolve().parents[1]
erros = []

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

def init(role, w=390):
    p = browser.new_page(viewport={'width': w, 'height': 844}, timezone_id='Europe/Lisbon', locale='pt-PT', service_workers='block', reduced_motion='reduce')
    p.set_default_timeout(8000)
    p.route('**/*', handle)
    p.on('pageerror', lambda e: erros.append((role, str(e))))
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
    p.select_option('#move', '2')
    p.click('#rf button')
    p.wait_for_selector('#posModal:visible')

def pwok(p):
    p.fill('#passModalInput', 'TesteFicticio')
    p.click('#passModalConfirm')
    p.wait_for_timeout(130)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'))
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
        measure('inicio')
        p.click('#ovTele')
        p.wait_for_timeout(300)
        measure('tele')
        p.click('#ovBack')
        p.click('.turno-card[data-t="1"]')
        p.locator('#ov .team-card-tall .team-toggle').click()
        p.wait_for_timeout(330)
        measure('detalhe')
        tab(p, 'tu')
        measure('turnos')
        p.locator('.ficha-btn[data-u="u1"]').first.click()
        p.wait_for_selector('#fichaMenuBtn')
        assert '50%' in p.inner_text('#tu') and '75%' in p.inner_text('#tu')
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
        p.click('#rpGen')
        assert not p.locator('#rpPrint').is_visible()
        assert 'válido' in p.inner_text('#rpOut')
        p.close()
        p = init('operacional', width)
        assert '50%' in p.inner_text('#myStatus')
        measure('registar')
        tab(p, 'team')
        p.click('#team summary')
        p.locator('.team-user-check[data-u="u1"]').check()
        p.wait_for_timeout(1150)
        assert p.inner_text('#ringPct') == '75%'
        assert p.locator('#teams .tele-card').count() == 1
        p.click('#teams .team-card-tall .team-toggle')
        p.wait_for_timeout(400)
        measure('equipa')
        p.click('#clearTeamFilter')
        p.wait_for_timeout(1100)
        assert p.inner_text('#ringPct') == '63%'
        p.evaluate('tables.registos.push(...[2,3,4].map(posicao=>({...tables.registos[0],posicao})));st.allDirty=true')
        p.locator('.team-user-check[data-u="u1"]').check()
        p.wait_for_timeout(1150)
        assert p.inner_text('#ringPct') == '100%'
        p.close()
        print('Aprovado', width)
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
    assert p.pdf(format='A4', print_background=True, prefer_css_page_size=True).startswith(b'%PDF')
    print('CSV e impressão OK')
    p.close()
    for role in ['inativo', 'externo', 'gestor', 'chefe_turno', 'operacional', 'chefe_cordas']:
        p = init(role)
        if role in ['inativo', 'externo']:
            assert not p.locator('#app').is_visible()
        if role in ['gestor', 'chefe_turno']:
            tab(p, 'manage')
            assert p.locator('.batch-user').count() == 2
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
        if role == 'operacional':
            assert p.locator('.tab:visible').count() == 2
            for mode in ['X', 'fora', 'Esc']:
                pos(p)
                if mode == 'X':
                    p.click('#posModalClose')
                elif mode == 'fora':
                    p.mouse.click(4, 4)
                else:
                    p.keyboard.press('Escape')
                p.wait_for_timeout(120)
                assert p.locator('#rf button').is_enabled()
                assert p.evaluate('tables.registos.length') == 3
            for ix in [0, 1]:
                pos(p)
                p.locator('.pos-option[data-pos="2"]').click()
                p.wait_for_timeout(160)
                assert p.evaluate('tables.registos.length') == 4
            assert '· 2' in p.locator('#mine').text_content()
            p.evaluate("failed='cid_estado'")
            tab(p, 'team')
            assert 'indisponíveis' in p.inner_text('#teamReadiness')
            p.evaluate("failed=''")
            tab(p, 'team')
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
